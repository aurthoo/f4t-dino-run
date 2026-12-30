import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import {
  useFree4TalkStore,
  type Free4TalkParticipant,
} from "../store/free4talkStore";
import { MultiplayerSession, type SessionStatus } from "./multiplayerSession";
import type {
  ClientAction,
  MultiWorld,
  Snapshot,
} from "../utils/multiplayerRun";

export interface MultiplayerHook {
  status: SessionStatus;
  snapshot: Snapshot | null;
  snapshotRef: MutableRefObject<Snapshot | null>;
  worldRef: MutableRefObject<MultiWorld | null>;
  roster: Free4TalkParticipant[];
  me: Free4TalkParticipant | null;
  isOwner: boolean;
  isPlayer: boolean;
  seat: 0 | 1 | null;
  sendAction: (action: ClientAction) => void;
  togglePause: () => void;
  returnToLobby: () => void;
  rematch: () => void;
  standalone: boolean;
  parentOrigin: string | null;
}

export function useMultiplayerSession(): MultiplayerHook {
  const me = useFree4TalkStore((state) => state.me);
  const remote = useFree4TalkStore((state) => state.participantList);
  const sessionRef = useRef<MultiplayerSession | null>(null);
  const snapshotRef = useRef<Snapshot | null>(null);
  const worldRef = useRef<MultiWorld | null>(null);
  const originRef = useRef<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<SessionStatus>("connecting");
  const [standalone, setStandalone] = useState(false);
  const [parentOrigin, setParentOrigin] = useState<string | null>(null);

  const post = useCallback((data: unknown) => {
    const origin = originRef.current;
    if (!origin) return;
    window.parent.postMessage(data, origin);
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent) return;
      if (!originRef.current) {
        originRef.current = event.origin;
        setParentOrigin(event.origin);
      }
      if (event.origin !== originRef.current) return;

      const message = event.data;
      if (!message || typeof message !== "object") return;

      if (message.cmd === "ME") {
        const participant = message.data as Free4TalkParticipant;
        useFree4TalkStore.getState().setMe(participant);
        setStandalone(false);
        sessionRef.current?.setMe(participant);
        return;
      }

      if (message.cmd === "PARTICIPANT_LIST") {
        const participantList = message.data as Free4TalkParticipant[];
        useFree4TalkStore.getState().setParticipantList(participantList);
        sessionRef.current?.setRemote(participantList);
        return;
      }

      if (message.cmd === "DISPLAY_MODE") {
        const mode = message.data as "NORMAL" | "MINIMIZED";
        useFree4TalkStore.getState().setDisplayMode(mode);
        sessionRef.current?.setDisplayMode(mode);
        return;
      }

      if (message.cmd === "READY") {
        sessionRef.current?.handleParentReady();
        return;
      }

      if (message.cmd !== "MESSAGE") return;
      const from = message.from;
      const data = message.data;
      if (typeof from !== "string" || data === undefined) return;
      sessionRef.current?.handleMessage(from, data);
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!me) return;

    if (!sessionRef.current) {
      sessionRef.current = new MultiplayerSession({
        me,
        getRemote: () => useFree4TalkStore.getState().participantList,
        send: (to, data) => {
          const origin = originRef.current;
          if (!origin) return;
          const toValue = Array.isArray(to) ? to.join("|") : to;
          window.parent.postMessage(
            {
              cmd: "MESSAGE",
              protocol: "TCP",
              from: me.id,
              to: toValue,
              data,
            },
            origin,
          );
        },
        sendParent: (data) => post(data),
        onSnapshot: (next) => {
          snapshotRef.current = next;
          worldRef.current = sessionRef.current?.getWorld() ?? null;
          setSnapshot(next);
        },
        onStatus: (next) => setStatus(next),
      });
    }

    sessionRef.current.setMe(me);
    sessionRef.current.setRemote(
      useFree4TalkStore.getState().participantList,
    );
    sessionRef.current.start();
  }, [me, post]);

  useEffect(() => {
    return () => sessionRef.current?.dispose();
  }, []);

  useEffect(() => {
    if (window.parent !== window) return;
    const timer = window.setTimeout(() => {
      if (!useFree4TalkStore.getState().me) setStandalone(true);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [me]);

  const sendAction = useCallback(
    (action: ClientAction) => {
      sessionRef.current?.sendAction(action);
    },
    [],
  );
  const togglePause = useCallback(() => {
    sessionRef.current?.togglePause();
  }, []);
  const returnToLobby = useCallback(() => {
    sessionRef.current?.sendAction({ type: "return-to-lobby" });
  }, []);
  const rematch = useCallback(() => {
    sessionRef.current?.sendAction({ type: "start" });
  }, []);

  const roster = useMemo<Free4TalkParticipant[]>(() => {
    if (!me) return remote;
    return [me, ...remote.filter((participant) => participant.id !== me.id)];
  }, [me, remote]);

  const player = me && snapshot ? snapshot.players[me.id] : undefined;
  const isOwner = me?.role === "OWNER";

  return {
    status,
    snapshot,
    snapshotRef,
    worldRef,
    roster,
    me,
    isOwner,
    isPlayer: Boolean(player),
    seat: player?.seat ?? null,
    sendAction,
    togglePause,
    returnToLobby,
    rematch,
    standalone,
    parentOrigin,
  };
}