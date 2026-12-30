import type { Snapshot } from "../utils/multiplayerRun";

interface ResultOverlayProps {
  snapshot: Snapshot;
  meId: string | null;
  isOwner: boolean;
  isPlayer: boolean;
  onRematch: () => void;
  onReturnToLobby: () => void;
}

export function ResultOverlay({
  snapshot,
  meId,
  isOwner,
  isPlayer,
  onRematch,
  onReturnToLobby,
}: ResultOverlayProps) {
  const result = snapshot.result;
  const ownerId = snapshot.seats[0];
  const guestId = snapshot.seats[1];
  const ownerScore = ownerId ? snapshot.players[ownerId]?.score ?? 0 : 0;
  const guestScore = guestId ? snapshot.players[guestId]?.score ?? 0 : 0;
  const winner = result?.winnerId ?? "draw";

  const winnerLabel =
    winner === "draw"
      ? "DRAW"
      : winner === meId
        ? "YOU WIN"
        : winner === ownerId
          ? "P1 WINS"
          : "P2 WINS";

  const reasonLabel =
    result?.reason === "target"
      ? "First to the round target"
      : result?.reason === "both-down"
        ? "Both players crashed"
        : "Opponent left";

  return (
    <div className="overlay">
      <div className="over-title">{winnerLabel}</div>
      <div className="score-final">
        {Math.max(ownerScore, guestScore)}
        <small>FINAL SCORE</small>
      </div>
      <div className="result-row">
        <span>
          P1{ownerId === meId ? " · YOU" : ""}
          <b>{ownerScore}</b>
        </span>
        <span>
          P2{guestId === meId ? " · YOU" : ""}
          <b>{guestScore}</b>
        </span>
      </div>
      <div className="best">{reasonLabel}</div>

      <div className="btn-row">
        {isOwner && isPlayer ? (
          <>
            <button
              className="btn-primary"
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                event.currentTarget.blur();
                onRematch();
              }}
            >
              REMATCH
            </button>
            <button
              className="btn-ghost"
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                event.currentTarget.blur();
                onReturnToLobby();
              }}
            >
              BACK TO LOBBY
            </button>
          </>
        ) : (
          <div className="tip">Waiting for the host to start the next round.</div>
        )}
      </div>
    </div>
  );
}