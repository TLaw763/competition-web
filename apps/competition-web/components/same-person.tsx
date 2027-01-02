"use client";

import { useCallback } from "react";
import { BffError } from "../lib/bff-client";
import type { SamePersonQuestion } from "../lib/types";
import { useConfirm } from "./confirm-dialog";

/** The organiser's answer for one person, added to their part of the request. */
export type PlayerAnswer = { participantId?: string; newPlayer?: boolean };
/** By the person's place in the request; empty when nothing was asked. */
export type PlayerAnswers = Map<number, PlayerAnswer>;

function questionsIn(e: unknown): SamePersonQuestion[] {
  if (!(e instanceof BffError) || e.status !== 409) return [];
  try {
    const body = JSON.parse(e.message) as { samePerson?: SamePersonQuestion[] };
    return body.samePerson ?? [];
  } catch {
    return [];
  }
}

/**
 * Sends a request that adds people. When the API answers that a name exists in
 * the group, asks "Is this the same person?" and sends it again with the
 * answers. Null when the organiser cancels: then nobody was added.
 */
export function useSamePerson() {
  const confirm = useConfirm();
  return useCallback(
    async <T,>(send: (answers: PlayerAnswers) => Promise<T>): Promise<T | null> => {
      const answers: PlayerAnswers = new Map();
      for (;;) {
        try {
          return await send(answers);
        } catch (e) {
          const questions = questionsIn(e);
          if (!questions.length) throw e;
          const confirmed = await confirm({
            title:
              questions.length === 1
                ? "Is this the same person?"
                : "Are these the same people?",
            body: (
              <Questions
                questions={questions}
                onAnswer={(index, answer) => answers.set(index, answer)}
              />
            ),
            confirmLabel: "Continue",
          });
          if (!confirmed) return null;
        }
      }
    },
    [confirm],
  );
}

/** Radio buttons, all required: the dialog's form can't be sent half answered. */
function Questions({
  questions,
  onAnswer,
}: {
  questions: SamePersonQuestion[];
  onAnswer: (index: number, answer: PlayerAnswer) => void;
}) {
  return (
    <div className="space-y-4">
      <p>
        Your group already has a player with this name. The same person keeps their
        matches and results from earlier events.
      </p>
      <div className="max-h-80 space-y-4 overflow-y-auto">
        {questions.map((q) => (
          <fieldset key={q.index} className="space-y-2">
            <legend className="font-medium text-foreground">
              {q.displayName}
              {q.email ? ` (${q.email})` : ""}
            </legend>
            {q.players.map((p) => (
              <label key={p.participantId} className="flex items-start gap-2">
                <input
                  type="radio"
                  className="mt-1"
                  name={`same-person-${q.index}`}
                  required
                  disabled={p.otherAccount}
                  onChange={() => onAnswer(q.index, { participantId: p.participantId })}
                />
                <span>
                  Yes, {p.displayName}
                  {p.events.length ? ` from ${p.events.join(", ")}` : ""}
                  {p.otherAccount
                    ? ". Has an account with another email: use that email to add them"
                    : ""}
                </span>
              </label>
            ))}
            <label className="flex items-start gap-2">
              <input
                type="radio"
                className="mt-1"
                name={`same-person-${q.index}`}
                required
                onChange={() => onAnswer(q.index, { newPlayer: true })}
              />
              <span>No, someone else: add a new player</span>
            </label>
          </fieldset>
        ))}
      </div>
    </div>
  );
}
