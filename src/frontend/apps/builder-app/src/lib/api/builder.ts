import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import {
  getCharacterClasses,
  getCharacterDetails,
  getSelectionRuleOptions,
  registerSelection,
  unregisterSelection,
  updateClassLevel,
  type CharacterClassesResponse,
  type CharacterDetailsResponse,
  type GetSelectionRuleOptionsResponse,
} from "@starlights/api-client";
import { apiClient } from "@/lib/api-client";
import { saveUnlockToken } from "@/lib/player";

export interface BuilderChoice {
  ruleId: string;
  registrationId: string;
  section: string;
  depth: number;
  name: string;
  type: string;
  parentName: string;
  parentType: string;
  parentElementId: string;
  level: number;
  slot: number;
  slots: number;
  /** may stay empty (a deity, Aurora's optional choices) */
  optional: boolean;
  selected: ({ elementId: string; name: string; source: string | null } & PickMarks) | null;
}

/**
 * What is said about something the character took when it is not known to meet what that asks for: one of the three, as
 * a sentence. Shown with it; the server never removes or changes a pick for it.
 */
export interface PickMarks {
  /** its requirements are not met now (an older pick, a character built elsewhere) */
  warning?: string | null;
  /** Starfall cannot tell whether they are met (a campaign, an optional rule) */
  askDm?: string | null;
  /** either of the two, and the DM agreed */
  allowed?: string | null;
  /** when that was noted */
  allowedAt?: string | null;
}

export interface PlayerSummary {
  name: string;
  characters: number;
  locked: boolean;
}

export interface CharacterListItem {
  characterId: string;
  name: string;
  portraitUrl?: string | null;
  level: number;
  build: string;
  playerName: string;
}

const keys = {
  choices: (id: string) => ["builder", id, "choices"] as const,
  options: (id: string, ruleId: string) => ["builder", id, "options", ruleId] as const,
  details: (id: string) => ["builder", id, "details"] as const,
  classes: (id: string) => ["builder", id, "classes"] as const,
  character: (id: string) => ["builder", id] as const,
  players: ["players"] as const,
  characters: (player: string | null) => ["characters", "by-player", player ?? "*"] as const,
};

/** The character's choices. Changes are worked through in the background: while the server says so, the query keeps asking. */
export function useBuilderChoices(characterId: string) {
  return useQuery({
    queryKey: keys.choices(characterId),
    queryFn: () => apiClient.get<{ choices: BuilderChoice[]; pending: boolean }>(`/api/characters/${characterId}/builder/choices`),
    refetchInterval: (query) => (query.state.data?.pending ? 400 : false),
    staleTime: 0,
  });
}

/**
 * Everything shown of the character is asked for again once the server is done with a change: what was read meanwhile
 * shows the character half-way. For the page itself, so that it happens once.
 */
export function useRefreshWhenDone(characterId: string, pending: boolean) {
  const qc = useQueryClient();
  const before = useRef(pending);
  useEffect(() => {
    if (before.current && !pending) {
      qc.invalidateQueries({ queryKey: keys.character(characterId) }).catch(() => {});
      qc.invalidateQueries({ queryKey: ["characters"] }).catch(() => {});
    }
    before.current = pending;
  }, [qc, characterId, pending]);
}

export function refreshCharacter(qc: QueryClient, characterId: string) {
  const refresh = () => qc.invalidateQueries({ queryKey: keys.character(characterId) }).catch(() => {});
  refresh();
  for (const delay of [600, 1500, 3000]) setTimeout(refresh, delay);
  // the sheet data (abilities, skills, statistics) is cached under the upstream character keys
  setTimeout(() => qc.invalidateQueries({ queryKey: ["characters"] }).catch(() => {}), 1500);
}

export function useChoiceOptions(characterId: string, ruleId: string, enabled: boolean) {
  return useQuery<GetSelectionRuleOptionsResponse>({
    queryKey: keys.options(characterId, ruleId),
    queryFn: () => getSelectionRuleOptions(apiClient, characterId, ruleId),
    enabled,
    staleTime: 10_000,
  });
}

export function usePickChoice(characterId: string) {
  const qc = useQueryClient();
  return useMutation({
    // dmAgreed: an exception the DM agreed to (the builder asks first), kept on record with the pick. With the pick the
    // choice already has, only that is noted
    mutationFn: ({ choice, elementId, dmAgreed }: { choice: BuilderChoice; elementId: string; dmAgreed?: boolean }) =>
      registerSelection(apiClient, characterId, choice.ruleId, { parentRegistration: choice.registrationId, elementId, ...(dmAgreed && { dmAgreed }) }),
    onSettled: () => refreshCharacter(qc, characterId),
  });
}

export function useClearChoice(characterId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (choice: BuilderChoice) =>
      unregisterSelection(apiClient, characterId, choice.ruleId, {
        parentRegistration: choice.registrationId,
        elementId: choice.selected!.elementId,
      }),
    onSettled: () => refreshCharacter(qc, characterId),
  });
}

export function useCharacterHeader(characterId: string) {
  return useQuery<CharacterDetailsResponse & { character: { playerName?: string } }>({
    queryKey: keys.details(characterId),
    queryFn: () => getCharacterDetails(apiClient, characterId),
  });
}

export function useCharacterClassList(characterId: string) {
  return useQuery<CharacterClassesResponse>({
    queryKey: keys.classes(characterId),
    queryFn: () => getCharacterClasses(apiClient, characterId),
  });
}

export function useSetClassLevel(characterId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ characterClassId, newLevel }: { characterClassId: string; newLevel: number }) =>
      updateClassLevel(apiClient, characterId, characterClassId, { newLevel }),
    onSettled: () => refreshCharacter(qc, characterId),
  });
}

export interface MulticlassOption {
  elementId: string;
  name: string;
  source: string;
  prerequisite: string | null;
  /** the character meets the prerequisites (ability scores), the class's own and those of the classes it has */
  eligible: boolean;
  /** what it asks for that only the DM can tell */
  askDm?: string | null;
}

export interface MulticlassTaken extends PickMarks {
  extraId: string;
  elementId: string;
  name: string;
}

/** The classes the character can take as an additional class, and the ones it has taken. */
export function useMulticlass(characterId: string) {
  return useQuery({
    queryKey: ["builder", characterId, "multiclass"],
    queryFn: () => apiClient.get<{ taken: MulticlassTaken[]; options: MulticlassOption[] }>(`/api/characters/${characterId}/multiclass`),
  });
}

export function useAddMulticlass(characterId: string) {
  const qc = useQueryClient();
  return useMutation({
    // dmAgreed: as for a pick (see usePickChoice); with a class the character already took, only that is noted
    mutationFn: ({ elementId, dmAgreed }: { elementId: string; dmAgreed?: boolean }) =>
      apiClient.post<{ elementId: string; dmAgreed?: boolean }, MulticlassTaken>(`/api/characters/${characterId}/multiclass`, { elementId, ...(dmAgreed && { dmAgreed }) }),
    onSettled: () => {
      refreshCharacter(qc, characterId);
      qc.invalidateQueries({ queryKey: ["builder", characterId, "multiclass"] }).catch(() => {});
    },
  });
}

export function useRemoveMulticlass(characterId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (extraId: string) => apiClient.delete(`/api/characters/${characterId}/multiclass/${extraId}`),
    onSettled: () => {
      refreshCharacter(qc, characterId);
      qc.invalidateQueries({ queryKey: ["builder", characterId, "multiclass"] }).catch(() => {});
    },
  });
}

export function useAssignPlayer(characterId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (playerName: string) => apiClient.put<{ playerName: string }, void>(`/api/characters/${characterId}/player`, { playerName }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.details(characterId) }).catch(() => {});
      qc.invalidateQueries({ queryKey: keys.players }).catch(() => {});
      qc.invalidateQueries({ queryKey: ["characters"] }).catch(() => {});
    },
  });
}

/** The longest name a character can have (the server's limit). */
export const MAX_CHARACTER_NAME = 100;

/**
 * Gives the character a new name. Part of the builder's snapshot like the story: the builder's Save keeps it, Discard
 * puts the old name back. Everything that shows the name is read again (the list, campaigns, the sheet).
 */
export function useRenameCharacter(characterId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => apiClient.put<{ name: string }, { name: string }>(`/api/characters/${characterId}/name`, { name }),
    onSettled: () => {
      for (const queryKey of [keys.character(characterId), ["characters"], ["campaigns"], ["sheet", characterId], ["fights"]]) {
        qc.invalidateQueries({ queryKey }).catch(() => {});
      }
    },
  });
}

export function usePlayers() {
  return useQuery({
    queryKey: keys.players,
    queryFn: () => apiClient.get<{ players: PlayerSummary[] }>("/api/characters/players"),
  });
}

/** The characters of one player, or everyone's when player is null. */
export function useCharacterList(player: string | null) {
  return useQuery({
    queryKey: keys.characters(player),
    queryFn: () =>
      apiClient.get<{ characters: CharacterListItem[] }>(player ? `/api/characters?player=${encodeURIComponent(player)}` : "/api/characters"),
  });
}

/** Checks a locked player's password; on success the unlock token is remembered by this browser. */
export function useUnlockPlayer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, password }: { name: string; password: string }) =>
      apiClient.post<{ name: string; password: string }, { name: string; token: string }>("/api/characters/players/unlock", { name, password }),
    onSuccess: (result) => {
      saveUnlockToken(result.name, result.token);
      qc.invalidateQueries({ queryKey: keys.players }).catch(() => {});
      qc.invalidateQueries({ queryKey: ["characters"] }).catch(() => {});
    },
  });
}

/** Sets, changes or (empty password) removes a player's password. */
export function useSetPlayerPassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, password }: { name: string; password: string }) =>
      apiClient.put<{ name: string; password: string }, { name: string; token: string }>("/api/characters/players/password", { name, password }),
    onSuccess: (result) => {
      if (result.token) saveUnlockToken(result.name, result.token);
      qc.invalidateQueries({ queryKey: keys.players }).catch(() => {});
    },
  });
}

export function useUploadPortrait(characterId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dataUrl: string) =>
      apiClient.post<{ data: string }, { portraitUrl: string }>(`/api/characters/${characterId}/portrait`, { data: dataUrl }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.details(characterId) }).catch(() => {});
      qc.invalidateQueries({ queryKey: ["characters"] }).catch(() => {});
    },
  });
}

export function useRemovePortrait(characterId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient.delete<void>(`/api/characters/${characterId}/portrait`),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.details(characterId) }).catch(() => {});
      qc.invalidateQueries({ queryKey: ["characters"] }).catch(() => {});
    },
  });
}

/**
 * The builder's Save and Discard (see the server's BuilderSessionEndpoints): opening the builder takes a snapshot of
 * the character; changes show at once but are kept for good only on Save, and Discard puts the character back.
 */
export interface BuilderSession {
  active: boolean;
  since: string | null;
  changed: boolean;
}

const sessionKey = (id: string) => ["builder", id, "session"] as const;

export function useBuilderSession(characterId: string) {
  return useQuery({
    queryKey: sessionKey(characterId),
    queryFn: () => apiClient.get<BuilderSession>(`/api/characters/${characterId}/builder/session`),
    // edits on every tab change it (the equipment, story and magic tabs save under their own keys)
    refetchInterval: 5000,
  });
}

export function useBuilderSessionActions(characterId: string) {
  const qc = useQueryClient();
  const base = `/api/characters/${characterId}/builder/session`;
  const set = (s: BuilderSession) => qc.setQueryData(sessionKey(characterId), s);
  return {
    start: useMutation({ mutationFn: () => apiClient.post<object, BuilderSession>(base, {}), onSuccess: set }),
    save: useMutation({ mutationFn: () => apiClient.post<object, BuilderSession>(`${base}/save`, {}), onSuccess: set }),
    discard: useMutation({
      mutationFn: () => apiClient.post<object, BuilderSession>(`${base}/discard`, {}),
      onSuccess: (s) => {
        set(s);
        // everything shown of the character (builder, equipment, magic, story, sheet) is as it was again
        qc.invalidateQueries().catch(() => {});
        refreshCharacter(qc, characterId);
      },
    }),
  };
}
