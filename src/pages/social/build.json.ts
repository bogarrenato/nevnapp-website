// Deliberately static: the request-time today.json is not proof that the
// deployed PNG/MP4 were regenerated. The reel builder fills in both dates.
export async function GET() {
  return new Response(JSON.stringify({
    imageDate: null,
    reelDate: null,
  }), { headers: { 'Content-Type': 'application/json' } });
}
