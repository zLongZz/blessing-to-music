"""Decode a local recording to 16 kHz mono PCM using IINA's FFmpeg 7 libraries.

The caller launches this in its own process with IINA's Frameworks directory
first in DYLD_LIBRARY_PATH so that FFmpeg can load its matching dependencies.
"""

import argparse
import ctypes as ct
import os
from pathlib import Path
import sys
import tempfile
import wave


class AudioFrame(ct.Structure):
    """Public AVFrame prefix in libavutil 59 (FFmpeg 7)."""

    _fields_ = [
        ('data', ct.c_void_p * 8), ('linesize', ct.c_int * 8),
        ('extended_data', ct.c_void_p), ('width', ct.c_int), ('height', ct.c_int),
        ('nb_samples', ct.c_int), ('format', ct.c_int),
    ]


def bind(lib, name, result, *arguments):
    fn = getattr(lib, name)
    fn.restype, fn.argtypes = result, arguments
    return fn


def decode(source, destination):
    frameworks = os.environ.get('DYLD_LIBRARY_PATH', '').split(os.pathsep)[0]
    if not frameworks or not Path(frameworks).is_absolute():
        raise ValueError('Missing IINA Frameworks directory')
    filters = ct.CDLL(str(Path(frameworks) / 'libavfilter.10.dylib'))
    util = ct.CDLL(str(Path(frameworks) / 'libavutil.59.dylib'))
    ptr, string, integer = ct.c_void_p, ct.c_char_p, ct.c_int
    if (bind(filters, 'avfilter_version', ct.c_uint)() >> 16,
            bind(util, 'avutil_version', ct.c_uint)() >> 16) != (10, 59):
        raise ValueError('Unsupported FFmpeg library version')
    error_text = bind(util, 'av_strerror', integer, integer, string, ct.c_size_t)

    def check(status):
        if status < 0:
            message = ct.create_string_buffer(256)
            error_text(status, message, len(message))
            raise ValueError(message.value.decode(errors='replace'))

    def required(address, name):
        if not address:
            raise ValueError(f'FFmpeg could not allocate or find {name}')
        return address

    graph = ptr(required(bind(filters, 'avfilter_graph_alloc', ptr)(), 'filter graph'))
    graph_free = bind(filters, 'avfilter_graph_free', None, ct.POINTER(ptr))
    frame_free = bind(util, 'av_frame_free', None, ct.POINTER(ptr))
    lookup = bind(filters, 'avfilter_get_by_name', ptr, string)
    allocate = bind(filters, 'avfilter_graph_alloc_filter', ptr, ptr, ptr, string)
    initialize = bind(filters, 'avfilter_init_str', integer, ptr, string)
    set_option = bind(util, 'av_opt_set', integer, ptr, string, string, integer)
    link = bind(filters, 'avfilter_link', integer, ptr, ct.c_uint, ptr, ct.c_uint)
    configure = bind(filters, 'avfilter_graph_config', integer, ptr, ptr)
    get_frame = bind(filters, 'av_buffersink_get_frame', integer, ptr, ptr)
    unref = bind(util, 'av_frame_unref', None, ptr)

    def make_filter(name):
        definition = required(lookup(name), name)
        return required(allocate(graph, definition, name), name)

    frame_ptr = ptr()
    try:
        input_filter = make_filter(b'amovie')
        # The filename is always passed as an option value, even with quotes or commas.
        check(set_option(input_filter, b'filename', os.fsencode(source), 1))
        check(set_option(input_filter, b'format_opts', b'protocol_whitelist=file', 1))
        check(initialize(input_filter, None))
        pcm_filter = make_filter(b'aformat')
        check(initialize(pcm_filter, b'sample_fmts=s16:sample_rates=16000:channel_layouts=mono'))
        output_filter = make_filter(b'abuffersink')
        check(initialize(output_filter, None))
        check(link(input_filter, 0, pcm_filter, 0))
        check(link(pcm_filter, 0, output_filter, 0))
        check(configure(graph, None))
        frame_ptr = ptr(required(bind(util, 'av_frame_alloc', ptr)(), 'audio frame'))
        frame = AudioFrame.from_address(frame_ptr.value)
        with wave.open(destination, 'wb') as writer:
            writer.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
            while True:
                status = get_frame(output_filter, frame_ptr)
                if status == -541478725:  # AVERROR_EOF
                    break
                check(status)
                length = frame.nb_samples * 2
                if frame.format != 1 or not frame.data[0] or not 0 < length <= frame.linesize[0]:
                    raise ValueError('Invalid decoded PCM frame')
                writer.writeframesraw(ct.string_at(frame.data[0], length))
                unref(frame_ptr)
            if not writer.getnframes():
                raise ValueError('The recording contains no audio samples')
    finally:
        frame_free(ct.byref(frame_ptr))
        graph_free(ct.byref(graph))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    source = args.source.resolve(strict=True)
    target = args.destination.resolve()
    if source == target:
        raise ValueError('Input and output paths must differ')
    temporary = tempfile.NamedTemporaryFile(dir=target.parent, delete=False)
    try:
        with temporary:
            decode(source, temporary)
        os.replace(temporary.name, target)
    finally:
        Path(temporary.name).unlink(missing_ok=True)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, AttributeError, wave.Error) as error:
        print(error, file=sys.stderr)
        sys.exit(1)
