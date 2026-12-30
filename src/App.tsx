import { useEffect } from "react";
import "./App.css";
import Game from "./components/Game";
import { useFree4TalkStore } from "./store/free4talkStore";
import { useGameStore } from "./store/gameStore";

function App() {
  const displayMode = useFree4TalkStore((state) => state.displayMode);
  const setMuted = useGameStore((state) => state.setMuted);

  useEffect(() => {
    // The app must be silent while the room window is minimized.
    if (displayMode === "MINIMIZED") setMuted(true);
  }, [displayMode, setMuted]);

  return (
    <>
      <main>
        <Game />
      </main>
      <div className="footer">Made by Aurtho · v1.1.0</div>
    </>
  );
}

export default App;
