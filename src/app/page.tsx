export default function Home() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem", maxWidth: "600px" }}>
      <h1>EchoDiagram API</h1>
      <p>Backend service for audio-interactive STEM diagram exploration.</p>
      <ul>
        <li>
          <a href="/api/health">/api/health</a> — Service &amp; Gemini key status
        </li>
        <li>
          <a href="/api/samples">/api/samples</a> — 4 pre-validated sample DiagramTrees
        </li>
      </ul>
    </main>
  );
}
