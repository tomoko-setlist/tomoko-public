export const SETLIST_PERFORMER_KINDS = ["PERSON", "GROUP", "TEXT"] as const;

export type SetlistPerformerKind = (typeof SETLIST_PERFORMER_KINDS)[number];

export type SetlistPerformerTarget = {
    personId?: number | null;
    groupId?: number | null;
};

export const resolveSetlistPerformerKind = ({
    personId,
    groupId,
}: SetlistPerformerTarget): SetlistPerformerKind => {
    if (personId != null && groupId != null) {
        throw new Error("出演者はpersonとgroupを同時に参照できません。");
    }
    if (personId != null) return "PERSON";
    if (groupId != null) return "GROUP";
    return "TEXT";
};

export const isSetlistPerformerTargetConsistent = (
    kind: SetlistPerformerKind,
    target: SetlistPerformerTarget,
): boolean => {
    try {
        return resolveSetlistPerformerKind(target) === kind;
    } catch {
        return false;
    }
};
