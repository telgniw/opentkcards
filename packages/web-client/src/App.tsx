import { t } from "./labels.js";
import { seatConnected, seatNames, useGame } from "./state.js";
import { GameScreen } from "./screens/GameScreen.js";
import { HomeScreen } from "./screens/HomeScreen.js";
import { LobbyScreen } from "./screens/LobbyScreen.js";

export function App() {
  const defaultWsUrl = typeof window !== "undefined"
    ? `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.hostname}:8080`
    : "ws://127.0.0.1:8080";
  const url = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? defaultWsUrl;
  const g = useGame(url);
  const s = g.state;
  switch (s.screen) {
    case "home":
      return <HomeScreen error={s.error} onCreate={g.create} onJoin={g.join} />;
    case "lobby":
      return <LobbyScreen room={s.room} code={s.code} mySeat={s.seat} onStart={g.start} onLeave={g.leave} />;
    case "game":
    case "gameover":
      return s.view ? (
        <GameScreen view={s.view} code={s.code} names={seatNames(s.room)} connected={seatConnected(s.room)} log={g.log} submitted={s.submittedQuestionId} error={s.error} onAnswer={g.answer} onLeave={g.leave} />
      ) : null;
    case "crashed":
      return (
        <div className="home">
          <p>{t("ui.crashed")}</p>
          <button onClick={g.leave}>{t("ui.leave")}</button>
        </div>
      );
    case "superseded":
      // leave clears this tab's stored session, so a refresh cannot
      // auto-resume and steal the seat back from the superseding tab
      return (
        <div className="home">
          <p>{t("ui.superseded")}</p>
          <button onClick={g.leave}>{t("ui.leave")}</button>
        </div>
      );
  }
}
