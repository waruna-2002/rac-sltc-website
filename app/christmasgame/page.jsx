export const metadata = {
  title: "Christmas Game",
  description:
    "Play the official Rotaract Club of SLTC Christmas Mini-Game and climb the festive leaderboard!",
};

export default function ChristmasGamePage() {
  return (
    <main className="relative min-h-[100dvh] w-full overflow-hidden bg-[#0B132B] text-[#F4F9FF] flex flex-col items-center justify-center md:px-4 md:py-4">
      {/* Game Stage: Mobile Fullscreen, Desktop Centered 9:16 Portrait Frame */}
      <div className="fixed inset-0 z-20 md:static md:z-10 w-full h-[100dvh] md:w-auto md:h-[min(calc(100dvh-2rem),880px)] md:aspect-[9/16] md:max-w-full md:rounded-3xl md:overflow-hidden md:shadow-[0_24px_80px_rgba(0,0,0,0.8)] bg-[#0B132B]">
        <iframe
          src="/christmasgame-embed/index.html"
          title="Rotaract Club of SLTC Christmas Game"
          className="w-full h-full border-0 block"
          allow="autoplay; fullscreen; gamepad; clipboard-write"
          allowFullScreen
        />
      </div>
    </main>
  );
}
