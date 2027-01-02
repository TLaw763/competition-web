import type { MatchLength } from "../lib/match-length";

export function MatchLengthFields({
  value,
  hasCut,
  onChange,
}: {
  value: MatchLength;
  hasCut: boolean;
  onChange: (value: MatchLength) => void;
}) {
  const style = "h-9 rounded-md border border-input bg-background px-3 text-foreground";
  return (
    <div className="flex flex-wrap gap-4 text-sm font-medium">
      <label className="flex flex-col gap-1">
        Match length
        <select
          className={style}
          value={value.gamesToWinMatch ?? 2}
          onChange={(e) => onChange({ gamesToWinMatch: e.target.value === "1" ? 1 : 2 })}
        >
          <option value="2">Best of 3</option>
          <option value="1">Best of 1</option>
        </select>
      </label>
      {hasCut && (
        <label className="flex flex-col gap-1">
          Top cut length
          <select
            className={style}
            value={value.cutGamesToWinMatch ?? ""}
            onChange={(e) =>
              onChange({
                cutGamesToWinMatch:
                  e.target.value === "" ? null : e.target.value === "1" ? 1 : 2,
              })
            }
          >
            <option value="">Same as Swiss</option>
            <option value="2">Best of 3</option>
            <option value="1">Best of 1</option>
          </select>
        </label>
      )}
    </div>
  );
}
