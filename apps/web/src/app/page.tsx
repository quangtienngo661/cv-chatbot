import { connection } from 'next/server';
import { ChatApp } from '../features/session/chat-app';

export default async function Page() {
  // Rendered per request, so that the scripts carry the nonce of this response's policy.
  await connection();
  return <ChatApp />;
}
