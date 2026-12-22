import { connection } from 'next/server';

export default async function Page() {
  // Rendered per request, so that the scripts carry the nonce of this response's policy.
  await connection();
  return (
    <main>
      <h1>CV Feedback</h1>
    </main>
  );
}
