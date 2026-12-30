import type { Free4TalkParticipant } from "../store/free4talkStore";
import type { Snapshot } from "../utils/multiplayerRun";

interface LobbyOverlayProps {
  roster: Free4TalkParticipant[];
  snapshot: Snapshot | null;
  meId: string | null;
  isOwner: boolean;
  parentOrigin: string | null;
  onReady: (ready: boolean) => void;
  onStart: () => void;
}

function shortId(id: string): string {
  return id.length > 8 ? id.slice(-6) : id;
}

export function LobbyOverlay({
  roster,
  snapshot,
  meId,
  isOwner,
  parentOrigin,
  onReady,
  onStart,
}: LobbyOverlayProps) {
  const players = snapshot?.players ?? {};
  const seats: [string | null, string | null] = snapshot?.seats ?? [null, null];
  const local = meId ? players[meId] : undefined;
  const bothSeats = Boolean(seats[0] && seats[1]);
  const bothReady =
    bothSeats &&
    Boolean(players[seats[0]!]?.ready && players[seats[1]!]?.ready);
  const canStart = Boolean(isOwner && local && bothReady);

  let hint = "Waiting for a guest to take the open seat.";
  if (bothSeats && !bothReady) hint = "Waiting for both players to be ready.";
  else if (bothReady && isOwner && local) hint = "Both ready — start the round.";
  else if (bothReady) hint = "Both players ready — waiting for the host to start.";
  else if (local && !isOwner) hint = "You are ready. Waiting for the host.";

  return (
    <div className="overlay">
      <div className="title">
        <span>DINO RUN</span>
        <span className="sub">MULTIPLAYER · LOBBY</span>
      </div>

      <div className="roster" aria-label="Participants">
        {roster.map((participant) => {
          const player = players[participant.id];
          const seat = player?.seat ?? null;
          const isMe = participant.id === meId;
          const seatLabel =
            seat === 0 ? "P1" : seat === 1 ? "P2" : "SPECTATOR";
          const roleLabel = participant.role === "OWNER" ? "HOST" : "GUEST";
          const readyLabel = player
            ? player.ready
              ? "READY"
              : "NOT READY"
            : "WATCHING";

          return (
            <div className={`participant${isMe ? " you" : ""}`} key={participant.id}>
              <span className="participant-id">
                {parentOrigin ? (
                  <iframe
                    title={`name-${participant.id}`}
                    src={`${parentOrigin}/external-app-client.html?type=name&id=${encodeURIComponent(participant.id)}`}
                    sandbox="allow-scripts allow-same-origin"
                    loading="lazy"
                  />
                ) : null}
                <span className="participant-text">
                  {participant.role === "OWNER" ? "Host" : "Guest"}{" "}
                  {shortId(participant.id)}
                </span>
              </span>
              <span className="participant-badges">
                <span className="badge">{seatLabel}</span>
                <span className="badge">{roleLabel}</span>
                <span
                  className={`badge${player ? (player.ready ? " ready" : "") : " spectator"}`}
                >
                  {readyLabel}
                </span>
                {isMe ? <span className="badge you-badge">YOU</span> : null}
              </span>
            </div>
          );
        })}
      </div>

      <div className="btn-row">
        {local ? (
          <button
            className={local.ready ? "btn-ghost" : "btn-primary"}
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              event.currentTarget.blur();
              onReady(!local.ready);
            }}
          >
            {local.ready ? "NOT READY" : "READY"}
          </button>
        ) : null}
        {isOwner && local ? (
          <button
            className="btn-primary"
            type="button"
            disabled={!canStart}
            onClick={(event) => {
              event.stopPropagation();
              event.currentTarget.blur();
              onStart();
            }}
          >
            START
          </button>
        ) : null}
        {!local ? (
          <div className="tip">You are spectating until a seat opens.</div>
        ) : null}
      </div>

      <div className="tip">{hint}</div>
      {!snapshot ? (
        <div className="best">Waiting for the host to publish the lobby…</div>
      ) : null}
    </div>
  );
}