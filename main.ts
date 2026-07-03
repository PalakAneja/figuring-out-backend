Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }
const GEMINI_KEY = Deno.env.get("GEMINI_KEY") || "";
const PINECONE_KEY = Deno.env.get("PINECONE_KEY") || "";
  const PINECONE_HOST = "https://figuring-out-4b62gij.svc.aped-4627-b74a.pinecone.io";

  let question = "";
  try {
    const data = await req.json();
    question = data.question;
  } catch(e) {
    return new Response(JSON.stringify({error: "bad request"}), {
      status: 400,
      headers: {"Content-Type": "application/json", "Access-Control-Allow-Origin": "*"}
    });
  }

  const embedRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${GEMINI_KEY}`,
    {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({
        model: "models/gemini-embedding-001",
        content: {parts: [{text: question}]}
      })
    }
  );
  const embedData = await embedRes.json();

  if (!embedData.embedding?.values) {
    return new Response(JSON.stringify({error: "embed failed", detail: embedData}), {
      status: 500,
      headers: {"Content-Type": "application/json", "Access-Control-Allow-Origin": "*"}
    });
  }

  const searchRes = await fetch(`${PINECONE_HOST}/query`, {
    method: "POST",
    headers: {"Api-Key": PINECONE_KEY, "Content-Type": "application/json"},
    body: JSON.stringify({vector: embedData.embedding.values, topK: 6, includeMetadata: true})
  });
  const searchData = await searchRes.json();
  const matches = searchData.matches || [];

  const context = matches.map((m: any, i: number) =>
    `[Source ${i+1}] Episode: ${m.metadata.episode_title} | Guest: ${m.metadata.guest}\n${m.metadata.chunk_text}`
  ).join("\n\n");

  const sources = matches.slice(0, 3).map((m: any) => ({
    episode_title: m.metadata.episode_title,
    episode_number: m.metadata.episode_number,
    guest: m.metadata.guest,
    youtube_link: m.metadata.youtube_link,
  }));

  const prompt = `You are an AI assistant answering questions using ONLY excerpts from Raj Shamani's Figuring Out podcast. Only use the excerpts below. Cite episodes naturally. Be practical and direct.\n\nEXCERPTS:\n${context}\n\nQUESTION: ${question}\n\nAnswer:`;

  const genRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_KEY}`,
    {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({contents: [{parts: [{text: prompt}]}]})
    }
  );
  const genData = await genRes.json();
  const answer = genData?.candidates?.[0]?.content?.parts?.[0]?.text ?? "no answer generated";

  return new Response(
    JSON.stringify({answer, sources}),
    {headers: {"Content-Type": "application/json", "Access-Control-Allow-Origin": "*"}}
  );
});
