const GEMINI_KEY = Deno.env.get("GEMINI_KEY") || "";
const PINECONE_KEY = Deno.env.get("PINECONE_KEY") || "";
const PINECONE_HOST = "https://figuring-out-4b62gij.svc.aped-4627-b74a.pinecone.io";

async function embed(text: string) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${GEMINI_KEY}`, {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({model: "models/gemini-embedding-001", content: {parts: [{text}]}})
  });
  const d = await r.json();
  return d.embedding?.values;
}

async function search(vector: number[]) {
  const r = await fetch(`${PINECONE_HOST}/query`, {
    method: "POST", headers: {"Api-Key": PINECONE_KEY, "Content-Type": "application/json"},
    body: JSON.stringify({vector, topK: 6, includeMetadata: true})
  });
  const d = await r.json();
  return d.matches || [];
}

async function generate(prompt: string) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_KEY}`, {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({contents: [{parts: [{text: prompt}]}]})
  });
  const d = await r.json();
  return d?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

Deno.serve(async (req) => {
  const cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type"};
  if (req.method === "OPTIONS") return new Response(null, {headers: cors});

  try {
    const {question} = await req.json();
    const vector = await embed(question);
    if (!vector) return new Response(JSON.stringify({error: "embed failed"}), {status: 500, headers: {...cors, "Content-Type": "application/json"}});

    const matches = await search(vector);
    const context = matches.map((m: any, i: number) => `[${i+1}] ${m.metadata.episode_title} | ${m.metadata.guest}\n${m.metadata.chunk_text}`).join("\n\n");
    const sources = matches.slice(0,3).map((m: any) => ({episode_title: m.metadata.episode_title, episode_number: m.metadata.episode_number, guest: m.metadata.guest, youtube_link: m.metadata.youtube_link}));

    const prompt = `Answer using ONLY these excerpts from Raj Shamani's Figuring Out podcast. Cite episodes naturally. Be practical.\n\nEXCERPTS:\n${context}\n\nQUESTION: ${question}\n\nAnswer:`;
    const answer = await generate(prompt);

    return new Response(JSON.stringify({answer, sources}), {headers: {...cors, "Content-Type": "application/json"}});
  } catch(e: any) {
    return new Response(JSON.stringify({error: e.message}), {status: 500, headers: {...cors, "Content-Type": "application/json"}});
  }
});
