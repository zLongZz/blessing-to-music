import { createReader } from './text-model-reader.mjs';
export { createReader } from './text-model-reader.mjs';
export function interpretBlessing(input){
  const reader=createReader({url:process.env.BLESSING_CHAT_URL,model:process.env.BLESSING_MODEL,
    token:process.env.BLESSING_CHAT_TOKEN});
  return reader(input);
}
