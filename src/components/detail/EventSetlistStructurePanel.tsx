import { Fragment, useEffect, useMemo, useState } from "react";

import { DetailPanel } from "./DetailUi";
import { formatDateYmd, formatTimeHm } from "../../lib/uiFormat";
import { ChevronDownIcon, FilterIcon, SetlistIcon, ViewfinderCircleIcon, XIcon } from "../ui";

import type {
    EventSetlistProgram,
    EventSetlistSlot,
    EventSetlistVariant,
    EventSetlistStructure,
} from "../../lib/eventSetlistStructure";
import type { EventSongPerformanceTrend, SetlistDetail, StageDetail } from "../../lib/setlistSearchDb/types";

type EventSetlistStructurePanelProps = {
    structure: EventSetlistStructure;
    stages: StageDetail[];
    onOpenStage: (stageId: number) => void;
    onOpenSong?: (songId: number) => void;
    loadSongStageIds?: (songId: number) => Promise<number[]>;
    loadStageSetlists?: (stageId: number) => Promise<SetlistDetail[]>;
    performanceTrends?: EventSongPerformanceTrend[];
};

const variantPerformer = (variant: EventSetlistVariant): string =>
    variant.performerName?.trim() ||
    variant.performers
        .map((performer) => performer.name.trim())
        .filter(Boolean)
        .join("・");

type PerformerVisibilityRule = (
    slot: EventSetlistProgram["slots"][number],
    variant: EventSetlistVariant,
) => boolean;

/**
 * 公開画面の見せ方は EventTag ではなく、生成済みの Program 構造から決める。
 * 差分が密集する Program は各曲に同じラベルを繰り返さず、短い見出しに集約する。
 */
type ProgramDisplayProfile = "STANDARD" | "VARIATION" | "DENSE_VARIATION";

function getProgramDisplayProfile(
    program: EventSetlistProgram,
): ProgramDisplayProfile {
    const differenceCount = program.slots.filter(
        (slot) => slot.classification !== "FIXED",
    ).length;

    if (differenceCount === 0) return "STANDARD";
    if (differenceCount * 2 >= program.slots.length) return "DENSE_VARIATION";
    return "VARIATION";
}

/**
 * 歌唱者は曲を見分ける材料になる時だけ出す。
 * 同じ歌唱者が続く構成では、Program 内で少ない担当曲だけを残す。
 */
function createPerformerVisibilityRule(
    program: EventSetlistProgram,
): PerformerVisibilityRule {
    const performerPositionCounts = new Map<string, number>();

    for (const slot of program.slots) {
        const labelsInSlot = new Set(
            slot.variants.map(variantPerformer).filter(Boolean),
        );
        for (const label of labelsInSlot) {
            performerPositionCounts.set(
                label,
                (performerPositionCounts.get(label) ?? 0) + 1,
            );
        }
    }

    const rarePerformerPositionLimit = Math.max(
        1,
        Math.floor(program.slots.length * 0.25),
    );

    return (slot, variant) => {
        const performer = variantPerformer(variant);
        if (!performer) return false;

        const labelsInSlot = new Set(
            slot.variants.map(variantPerformer).filter(Boolean),
        );
        if (labelsInSlot.size > 1) return true;

        return (
            slot.variants.length === 1 &&
            (performerPositionCounts.get(performer) ?? 0) <=
                rarePerformerPositionLimit
        );
    };
}

const sectionForSlot = (slot: EventSetlistProgram["slots"][number]): string | null => {
    const sections = [...new Set(
        slot.variants
            .map((variant) => variant.section?.trim())
            .filter((section): section is string => Boolean(section && section !== "本編")),
    )];
    return sections.length === 1 ? sections[0] : null;
};

const representativeVariant = (
    slot: EventSetlistProgram["slots"][number],
): EventSetlistVariant | undefined =>
    [...slot.variants].sort(
        (left, right) =>
            right.occurrences.length - left.occurrences.length || left.key.localeCompare(right.key),
    )[0];

type RotationStageCombination = {
    stageId: number;
    variants: EventSetlistVariant[];
};

type SingleStageException = {
    stageId: number;
    slots: Array<{
        slot: EventSetlistSlot;
        base: EventSetlistVariant | null;
        exceptionVariants: EventSetlistVariant[];
    }>;
};

/**
 * ほぼ全公演で同じセトリなのに、1公演だけ差し替え・追加があるケースは
 * 「回替わり」として候補を並べず、通常のセトリに対する例外として見せる。
 * 2公演だけの比較はどちらが通常か判断できないため対象にしない。
 */
function findSingleStageException(
    slots: EventSetlistSlot[],
    programStageIds: number[],
): SingleStageException | null {
    if (programStageIds.length < 3) return null;
    const programStageIdSet = new Set(programStageIds);
    const candidates: SingleStageException["slots"] = [];

    for (const slot of slots) {
        if (slot.classification === "FIXED") continue;
        const stageIdsByVariant = slot.variants.map((variant) => ({
            variant,
            stageIds: new Set(
                variant.occurrences
                    .map((occurrence) => occurrence.stageId)
                    .filter((stageId) => programStageIdSet.has(stageId)),
            ),
        }));
        const base = stageIdsByVariant.find(({ stageIds }) =>
            stageIds.size === programStageIds.length - 1,
        );
        const exceptionVariants = stageIdsByVariant.filter(({ stageIds, variant }) =>
            variant !== base?.variant && stageIds.size === 1,
        );
        const exceptionStageIds = new Set(
            exceptionVariants.flatMap(({ stageIds }) => [...stageIds]),
        );

        // ROTATION は通常曲が「例外の1公演以外すべて」にあり、SUBSET は
        // その1公演にだけ追加された曲だけで構成される時だけ畳む。
        const isReplacement = Boolean(base) &&
            exceptionVariants.length === stageIdsByVariant.length - 1;
        const isAddition = !base &&
            stageIdsByVariant.length > 0 &&
            exceptionVariants.length === stageIdsByVariant.length;
        if ((!isReplacement && !isAddition) || exceptionStageIds.size !== 1) continue;

        candidates.push({
            slot,
            base: base?.variant ?? null,
            exceptionVariants: exceptionVariants.map(({ variant }) => variant),
        });
    }

    if (candidates.length === 0) return null;
    const exceptionStageIds = new Set(
        candidates.flatMap((candidate) =>
            candidate.exceptionVariants.flatMap((variant) =>
                variant.occurrences.map((occurrence) => occurrence.stageId),
            ),
        ),
    );
    if (exceptionStageIds.size !== 1) return null;
    const stageId = [...exceptionStageIds][0];
    if (stageId === undefined || !programStageIdSet.has(stageId)) return null;

    // 同じセクションに通常の回替わりが混ざる場合は、例外表示に寄せない。
    const hasUnexplainedDifference = slots.some((slot) =>
        slot.classification !== "FIXED" && !candidates.some((candidate) => candidate.slot === slot),
    );
    return hasUnexplainedDifference ? null : { stageId, slots: candidates };
}

/**
 * 隣接する回替わりは、曲ごとの独立した選択肢ではなく、当日の組合せとして
 * 見せる。スロットをまたいだ直積は作らず、同じ stageId に実際に現れた
 * 組合せだけを集約する。
 */
function rotationBlockAt(
    slots: EventSetlistSlot[],
    index: number,
): EventSetlistSlot[] | null {
    const first = slots[index];
    const section = first ? sectionForSlot(first) : null;
    const hasVariation = (slot: EventSetlistSlot): boolean =>
        slot.classification === "ROTATION" || slot.variants.length >= 2;
    if (!first || !hasVariation(first) || !section) return null;

    const block = [first];
    for (let cursor = index + 1; cursor < slots.length; cursor += 1) {
        const slot = slots[cursor];
        if (
            !slot ||
            sectionForSlot(slot) !== section ||
            slot.displayOrder !== block.at(-1)!.displayOrder + 1
        ) {
            break;
        }
        block.push(slot);
    }
    return block.length >= 2 ? block : null;
}

function rotationBlocks(slots: EventSetlistSlot[]): EventSetlistSlot[][] {
    const blocks: EventSetlistSlot[][] = [];
    for (let index = 0; index < slots.length; index += 1) {
        const block = rotationBlockAt(slots, index);
        if (!block) continue;
        blocks.push(block);
        index += block.length - 1;
    }
    return blocks;
}

function buildRotationStageCombinations(slots: EventSetlistSlot[]): RotationStageCombination[] {
    const variantsByStage = new Map<
        number,
        Map<string, { variant: EventSetlistVariant; musicOrder: number | null; slotIndex: number }>
    >();
    slots.forEach((slot, slotIndex) => {
        for (const variant of slot.variants) {
            for (const occurrence of variant.occurrences) {
                const rows = variantsByStage.get(occurrence.stageId) ?? new Map();
                const key = occurrence.setlistEntryId === undefined
                    ? `${slotIndex}:${variant.key}`
                    : String(occurrence.setlistEntryId);
                rows.set(key, {
                    variant,
                    musicOrder: occurrence.musicOrder ?? null,
                    slotIndex,
                });
                variantsByStage.set(occurrence.stageId, rows);
            }
        }
    });
    return [...variantsByStage.entries()].map(([stageId, rows]) => ({
        stageId,
        variants: [...rows.values()]
            .sort((left, right) =>
                (left.musicOrder ?? Number.MAX_SAFE_INTEGER) - (right.musicOrder ?? Number.MAX_SAFE_INTEGER) ||
                left.slotIndex - right.slotIndex ||
                left.variant.key.localeCompare(right.variant.key),
            )
            .map(({ variant }) => variant),
    }));
}

const variationRangeLabel = (slots: EventSetlistSlot[]): string => {
    const sourceOrders = [...new Set(
        slots.flatMap((slot) => slot.variants.flatMap((variant) =>
            variant.occurrences.map((occurrence) => occurrence.musicOrder),
        )),
    )].filter((order): order is number =>
        typeof order === "number" && Number.isInteger(order) && order > 0,
    ).sort((left, right) => left - right);
    const orders = sourceOrders.length > 0
        ? sourceOrders
        : slots.map((slot) => slot.displayOrder);
    return orders.length === 2
        ? `${orders[0]}・${orders[1]}`
        : `${orders[0]}〜${orders[orders.length - 1]!}`;
};

type VariantLabel = {
    display: string;
    full: string;
};

const compactPatternLabel = (pattern: string): string => {
    const normalized = pattern.trim();
    const alphabetPattern = normalized.match(/^([A-ZＡ-Ｚ])パターン$/u);
    if (alphabetPattern?.[1]) return alphabetPattern[1];
    if (normalized === "昼公演") return "昼";
    if (normalized === "夜公演") return "夜";
    return normalized;
};

const circledStageNumber = (stageNumber: number): string => {
    if (stageNumber >= 1 && stageNumber <= 20) {
        return String.fromCodePoint(0x2460 + stageNumber - 1);
    }
    if (stageNumber >= 21 && stageNumber <= 35) {
        return String.fromCodePoint(0x3251 + stageNumber - 21);
    }
    if (stageNumber >= 36 && stageNumber <= 50) {
        return String.fromCodePoint(0x32b1 + stageNumber - 36);
    }
    return `#${stageNumber}`;
};

const formatStageNumberRange = (numbers: number[]): string => {
    const ranges: number[][] = [];
    for (const number of numbers) {
        const current = ranges.at(-1);
        if (current && number === current.at(-1)! + 1) {
            current.push(number);
        } else {
            ranges.push([number]);
        }
    }

    return ranges.map((range) => {
        const first = range[0];
        const last = range.at(-1)!;
        if (range.length === 1) return circledStageNumber(first);
        if (range.length === 2) {
            return `${circledStageNumber(first)}${circledStageNumber(last)}`;
        }
        return `${circledStageNumber(first)}–${circledStageNumber(last)}`;
    }).join(" / ");
};

const summarizePatternLabels = (patterns: string[]): string => {
    const compactLabels = patterns.map(compactPatternLabel);
    if (compactLabels.length <= 3) return compactLabels.join("/");
    return `${compactLabels[0]}ほか${compactLabels.length - 1}`;
};

function getVariantLabels(
    variants: EventSetlistVariant[],
    stageById: Map<number, StageDetail>,
): { labels: Map<string, VariantLabel>; kind: "pattern" | "stageNumber" } | null {
    const patternEntries = variants.map((variant) => {
        const patterns = [...new Set(
            variant.occurrences
                .map((occurrence) => stageById.get(occurrence.stageId)?.pattern)
                .filter((pattern): pattern is string => Boolean(pattern?.trim()))
                .map((pattern) => pattern.trim())
                .filter(Boolean),
        )];
        return [variant.key, patterns] as const;
    });

    if (patternEntries.every(([, patterns]) => patterns.length > 0)) {
        const signatures = patternEntries.map(([, patterns]) => [...patterns].sort().join("\u0000"));
        const displayLabels = patternEntries.map(([, patterns]) => summarizePatternLabels(patterns));
        if (
            new Set(signatures).size === signatures.length &&
            new Set(displayLabels).size === displayLabels.length
        ) {
            return {
                labels: new Map(patternEntries.map(([key, patterns], index) => [
                    key,
                    {
                        display: displayLabels[index],
                        full: patterns.join(" / "),
                    },
                ])),
                kind: "pattern",
            };
        }
    }

    const stageNumberEntries = variants.map((variant) => {
        const numbers = [...new Set(
            variant.occurrences
                .map((occurrence) => stageById.get(occurrence.stageId)?.eventStageNumber)
                .filter((stageNumber): stageNumber is number =>
                    typeof stageNumber === "number" && stageNumber > 0,
                ),
        )].sort((left, right) => left - right);
        return [variant.key, numbers] as const;
    });

    if (stageNumberEntries.some(([, numbers]) => numbers.length === 0)) return null;

    return {
        labels: new Map(stageNumberEntries.map(([key, numbers]) => [
            key,
            {
                display: formatStageNumberRange(numbers),
                full: numbers.map((number) => `第${number}公演`).join(" / "),
            },
        ])),
        kind: "stageNumber",
    };
}

const patternLabelRank = (label: string): number => {
    if (label === "昼") return 0;
    if (label === "夜") return 1;
    return 2;
};

function sortVariantsForDisplay(
    variants: EventSetlistVariant[],
    variantLabels: ReturnType<typeof getVariantLabels>,
    stageById: Map<number, StageDetail>,
): EventSetlistVariant[] {
    if (!variantLabels) return variants;

    return [...variants].sort((left, right) => {
        if (variantLabels.kind === "stageNumber") {
            const firstStageNumber = (variant: EventSetlistVariant) =>
                Math.min(...variant.occurrences.map((occurrence) =>
                    stageById.get(occurrence.stageId)?.eventStageNumber ?? Number.POSITIVE_INFINITY,
                ));
            return firstStageNumber(left) - firstStageNumber(right);
        }

        const leftLabel = variantLabels.labels.get(left.key)?.display ?? "";
        const rightLabel = variantLabels.labels.get(right.key)?.display ?? "";
        return patternLabelRank(leftLabel) - patternLabelRank(rightLabel) ||
            leftLabel.localeCompare(rightLabel, "ja", { numeric: true });
    });
}

function canCompareProgramPhases(programs: EventSetlistProgram[]): boolean {
    if (programs.length !== 2) return false;
    const reference = programs[0];
    if (!reference || !reference.slots.some((slot) => slot.classification === "ROTATION")) {
        return false;
    }
    const comparison = programs[1];
    const hasChangedRotation = reference.slots.some((slot, index) => {
        if (slot.classification !== "ROTATION") return false;
        const other = comparison?.slots[index];
        const signature = (target: EventSetlistSlot | undefined) => target?.variants
            .map((variant) => `${variant.songId}\u0000${variantPerformer(variant)}`)
            .sort()
            .join("\u0001") ?? "";
        return signature(slot) !== signature(other);
    });
    if (!hasChangedRotation) return false;
    return programs.slice(1).every((program) =>
        program.slots.length === reference.slots.length && program.slots.every((slot, index) => {
            const referenceSlot = reference.slots[index];
            if (!referenceSlot) return false;
            if (referenceSlot.classification !== "FIXED") return true;
            const songId = representativeVariant(slot)?.songId;
            return slot.classification === "FIXED" && songId === representativeVariant(referenceSlot)?.songId;
        }),
    );
}

export function EventSetlistStructurePanel({
    structure,
    stages,
    onOpenStage,
    onOpenSong,
    loadSongStageIds,
    loadStageSetlists,
    performanceTrends,
}: EventSetlistStructurePanelProps) {
    const [selectedProgramKey, setSelectedProgramKey] = useState(
        structure.programs[0]?.key ?? "",
    );
    const selectedProgram =
        structure.programs.find((program) => program.key === selectedProgramKey) ??
        structure.programs[0];
    const stageById = useMemo(
        () => new Map(stages.map((stage) => [stage.stageId, stage])),
        [stages],
    );

    if (structure.template === "PERFORMANCE_STATS") {
        return (
            <PerformanceStatisticsPanel
                structure={structure}
                stages={stages}
                onOpenStage={onOpenStage}
                onOpenSong={onOpenSong}
                loadSongStageIds={loadSongStageIds}
                loadStageSetlists={loadStageSetlists}
                performanceTrends={performanceTrends}
            />
        );
    }
    if (!selectedProgram) return null;
    const phaseComparison = canCompareProgramPhases(structure.programs);
    const showPerformer = createPerformerVisibilityRule(selectedProgram);
    const displayProfile = getProgramDisplayProfile(selectedProgram);
    const displaySlots = selectedProgram.slots.map((slot) => ({
        slot,
        section: sectionForSlot(slot),
        representative: representativeVariant(slot),
    }));
    const sectionGroups = displaySlots.reduce<
        Array<{ section: string | null; slots: typeof displaySlots }>
    >((groups, displaySlot) => {
        const previous = groups.at(-1);
        if (previous?.section === displaySlot.section) {
            previous.slots.push(displaySlot);
        } else {
            groups.push({ section: displaySlot.section, slots: [displaySlot] });
        }
        return groups;
    }, []);

    return (
        <DetailPanel className="overflow-hidden">
            <header className="px-3 py-2 sm:px-4">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <SetlistIcon className="h-3.5 w-3.5" />
                    セトリまとめ
                </h2>
                {structure.publicNote ? (
                    <p className="mt-1 max-w-2xl text-[11px] leading-4 text-slate-500">
                        {structure.publicNote}
                    </p>
                ) : null}
            </header>

            {structure.programs.length > 1 && !phaseComparison ? (
                <ProgramTabs
                    programs={structure.programs}
                    selectedKey={selectedProgram.key}
                    onSelect={setSelectedProgramKey}
                />
            ) : null}

            {displayProfile === "DENSE_VARIATION" ? (
                <p className="border-t border-slate-200 px-3 py-1 text-[10px] text-slate-500 sm:px-4">
                    公演ごとに異なる曲
                </p>
            ) : null}

            <div className="border-t border-slate-300 pb-2">
                {sectionGroups.map(({ section, slots }) => {
                    const compactSection = Boolean(section && slots.length === 1);
                    const sectionSlots = slots.map((displaySlot) => displaySlot.slot);
                    const singleStageException = findSingleStageException(
                        sectionSlots,
                        selectedProgram.stageIds,
                    );
                    const exceptionBySlot = new Map(
                        singleStageException?.slots.map((exception) => [exception.slot, exception]) ?? [],
                    );
                    const sectionRotationBlocks = rotationBlocks(
                        sectionSlots.filter((slot) => !exceptionBySlot.has(slot)),
                    );
                    return (
                    <section key={slots[0]?.slot.displayKey}>
                        {section && !compactSection ? (
                            <h3 className="px-3 pt-1 pb-0 text-[10px] font-semibold tracking-wide text-slate-500 sm:px-4">
                                {section}
                            </h3>
                        ) : null}
                        <ol
                            className={
                                section && !compactSection
                                    ? "mx-3 border-l-2 border-slate-200 pl-2 sm:mx-4"
                                    : "ml-3 border-l-2 border-transparent pl-2 pr-3 sm:ml-4 sm:pr-4"
                            }
                        >
                            {slots.map(({ slot, representative }) => {
                                const singleStageExceptionSlot = exceptionBySlot.get(slot);
                                if (singleStageExceptionSlot && !singleStageExceptionSlot.base) {
                                    return null;
                                }
                                const displaySlot: EventSetlistSlot = singleStageExceptionSlot?.base
                                    ? { ...slot, classification: "FIXED", variants: [singleStageExceptionSlot.base] }
                                    : slot;
                                const displayRepresentative = singleStageExceptionSlot?.base ?? representative;
                                const rotationBlock = sectionRotationBlocks.find((block) =>
                                    block.includes(slot),
                                );
                                if (rotationBlock) {
                                    if (rotationBlock[0] !== slot) return null;
                                    return (
                                        <RotationSlotBlock
                                            key={rotationBlock[0]!.displayKey}
                                            slots={rotationBlock}
                                            phasePrograms={phaseComparison ? structure.programs : undefined}
                                            stageById={stageById}
                                            onOpenStage={onOpenStage}
                                            onOpenSong={onOpenSong}
                                        />
                                    );
                                }
                                const isDifference = displaySlot.classification !== "FIXED";
                                const variantLabels = isDifference
                                    ? getVariantLabels(displaySlot.variants, stageById)
                                    : null;
                                const displayVariants = isDifference
                                    ? sortVariantsForDisplay(displaySlot.variants, variantLabels, stageById)
                                    : displaySlot.variants;
                                const slotContent = isDifference ? (
                                    <div
                                        className={variantLabels
                                            ? `grid min-w-0 grid-cols-[fit-content(4.5rem)_minmax(0,1fr)] gap-x-1.5 gap-y-0.5 ${compactSection ? "" : "border-l-2 border-slate-300 pl-2"} sm:grid-cols-[fit-content(7rem)_minmax(0,1fr)]`
                                            : `min-w-0 space-y-0.5 ${compactSection ? "" : "border-l-2 border-slate-300 pl-2"}`}
                                    >
                                        {displayVariants.map((variant) => {
                                            const label = variantLabels?.labels.get(variant.key);
                                            return variantLabels ? (
                                                <Fragment key={variant.key}>
                                                    <span
                                                        className="line-clamp-2 self-baseline text-[10px] font-semibold leading-4 text-slate-500"
                                                        title={label?.full}
                                                        aria-label={label?.full}
                                                    >
                                                        {label?.display}
                                                    </span>
                                                    <VariantRow
                                                        variant={variant}
                                                        onOpenSong={onOpenSong}
                                                        showPerformer={showPerformer(slot, variant)}
                                                    />
                                                </Fragment>
                                            ) : (
                                                <VariantRow
                                                    key={variant.key}
                                                    variant={variant}
                                                    onOpenSong={onOpenSong}
                                                    showPerformer={showPerformer(slot, variant)}
                                                />
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <VariantRow
                                        variant={displayRepresentative}
                                        onOpenSong={onOpenSong}
                                        showPerformer={
                                            displaySlot.variants.length === 1 &&
                                            Boolean(displayRepresentative) &&
                                            showPerformer(slot, displayRepresentative!)
                                        }
                                    />
                                );
                                return (
                            <li
                                key={slot.displayKey}
                                className={`grid grid-cols-[1.75rem_minmax(0,1fr)] gap-1.5 py-1 text-xs sm:grid-cols-[2rem_minmax(0,1fr)] ${
                                    compactSection
                                        ? "border-y border-slate-200"
                                        : "border-b border-slate-200 last:border-b-0"
                                }`}
                            >
                                <span className="text-right tabular-nums text-slate-400">
                                    {slot.displayOrder}
                                </span>
                                {compactSection && section ? (
                                    <div className="grid min-w-0 grid-cols-[fit-content(5rem)_minmax(0,1fr)] items-baseline gap-1">
                                        <span
                                            className="flex self-stretch items-baseline border-r border-slate-200 pr-1"
                                            title={section}
                                            aria-label={`セクション: ${section}`}
                                        >
                                            <span className="line-clamp-2 text-[10px] font-semibold leading-4 tracking-wide text-slate-500">
                                                {section}
                                            </span>
                                        </span>
                                        <div className="min-w-0">
                                            {slotContent}
                                        </div>
                                    </div>
                                ) : (
                                    slotContent
                                )}
                            </li>
                                );
                            })}
                        </ol>
                        {!phaseComparison && sectionRotationBlocks.map((rotationBlock) => (
                            <RotationCombinationDetails
                                key={rotationBlock[0]!.displayKey}
                                slots={rotationBlock}
                                stageById={stageById}
                                onOpenStage={onOpenStage}
                                onOpenSong={onOpenSong}
                                showPerformer={showPerformer}
                            />
                        ))}
                        {singleStageException ? (
                            <SingleStageExceptionDetails
                                exception={singleStageException}
                                stageById={stageById}
                                onOpenStage={onOpenStage}
                                onOpenSong={onOpenSong}
                            />
                        ) : null}
                        {section && !compactSection ? (
                            <div
                                aria-hidden="true"
                                className="mb-1 ml-3 h-1.5 border-l-2 border-slate-200 sm:ml-4"
                            >
                                <div className="h-full w-4 border-b-2 border-slate-200" />
                            </div>
                        ) : null}
                    </section>
                    );
                })}
            </div>
        </DetailPanel>
    );
}

function RotationSlotBlock({
    slots,
    phasePrograms,
    stageById,
    onOpenStage,
    onOpenSong,
}: {
    slots: EventSetlistSlot[];
    phasePrograms?: EventSetlistProgram[];
    stageById: Map<number, StageDetail>;
    onOpenStage: (stageId: number) => void;
    onOpenSong?: (songId: number) => void;
}) {
    const rangeLabel = variationRangeLabel(slots);
    const section = sectionForSlot(slots[0]!);

    const candidateList = (sourceSlots: EventSetlistSlot[]) => {
        const candidates = new Map<
            string,
            { variant: EventSetlistVariant; performerNames: Set<string> }
        >();
        for (const slot of sourceSlots) {
            for (const variant of slot.variants) {
                const key = `${variant.songId}\u0000${variant.songVersionId ?? ""}`;
                const candidate = candidates.get(key) ?? {
                    variant,
                    performerNames: new Set<string>(),
                };
                const performer = variantPerformer(variant);
                if (performer) candidate.performerNames.add(performer);
                candidates.set(key, candidate);
            }
        }
        return (
            <div className="mt-0.5 min-w-0 space-y-0.5">
                {[...candidates.values()].map(({ variant, performerNames }) => (
                    <VariantRow
                        key={variant.key}
                        variant={variant}
                        onOpenSong={onOpenSong}
                        showPerformer={performerNames.size === 1}
                    />
                ))}
            </div>
        );
    };

    return (
        <li className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-1.5 border-b border-slate-200 py-1 text-xs last:border-b-0 sm:grid-cols-[2rem_minmax(0,1fr)]">
            <span className="pt-0.5 text-right tabular-nums text-slate-400">{rangeLabel}</span>
            <div
                className="min-w-0 border-l-2 border-slate-300 pl-2"
                aria-label={`${section ?? "回替わり"}（${rangeLabel}曲目）の候補`}
            >
                {phasePrograms ? (
                    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                        {phasePrograms.map((program) => {
                            const programSlots = slots.map((slot) =>
                                program.slots.find((candidate) => candidate.displayOrder === slot.displayOrder),
                            ).filter((slot): slot is EventSetlistSlot => Boolean(slot));
                            const programPerformerRule = createPerformerVisibilityRule(program);
                            return (
                                <section key={program.key} className="min-w-0">
                                    <h4 className="border-b border-slate-200 pb-0.5 text-[10px] font-semibold text-slate-500">
                                        {program.label}
                                    </h4>
                                    {candidateList(programSlots)}
                                    <RotationCombinationDetails
                                        slots={programSlots}
                                        stageById={stageById}
                                        onOpenStage={onOpenStage}
                                        onOpenSong={onOpenSong}
                                        showPerformer={programPerformerRule}
                                        embedded
                                    />
                                </section>
                            );
                        })}
                    </div>
                ) : (
                    <>
                        <h4 className="border-b border-slate-200 pb-0.5 text-[10px] font-semibold text-slate-500">
                            {section ?? "回替わり"}（{rangeLabel}曲目）
                        </h4>
                        {candidateList(slots)}
                    </>
                )}
            </div>
        </li>
    );
}

function RotationCombinationDetails({
    slots,
    stageById,
    onOpenStage,
    onOpenSong,
    showPerformer,
    embedded = false,
}: {
    slots: EventSetlistSlot[];
    stageById: Map<number, StageDetail>;
    onOpenStage: (stageId: number) => void;
    onOpenSong?: (songId: number) => void;
    showPerformer: PerformerVisibilityRule;
    embedded?: boolean;
}) {
    // 組合せ詳細では実際の歌唱者を常に併記する。呼び出し側の規則は
    // 既存API互換のため受け取るが、候補一覧とは意図的に別扱いにする。
    void showPerformer;
    const [isOpen, setIsOpen] = useState(false);
    const combinations = buildRotationStageCombinations(slots).sort((left, right) => {
        const leftStage = stageById.get(left.stageId);
        const rightStage = stageById.get(right.stageId);
        return (leftStage?.date ?? "").localeCompare(rightStage?.date ?? "") ||
            (leftStage?.startTime ?? "").localeCompare(rightStage?.startTime ?? "") ||
            left.stageId - right.stageId;
    });
    const rangeLabel = variationRangeLabel(slots);
    const section = sectionForSlot(slots[0]!);

    return (
        <details
            className={`${embedded ? "mt-1" : "mx-3 mt-1 sm:mx-4"} border border-slate-200 bg-slate-50 text-xs`}
            onToggle={(event) => setIsOpen(event.currentTarget.open)}
        >
            <summary className="flex cursor-pointer items-center justify-between gap-3 px-2 py-1 text-[11px] font-semibold text-slate-600 marker:text-slate-400">
                <span>{section ? `${section}（${rangeLabel}曲目）` : `${rangeLabel}曲目`}の公演別セットリスト</span>
                <span className="shrink-0 tabular-nums text-slate-400">{combinations.length}公演</span>
            </summary>
            {isOpen ? <ul
                className="grid min-w-0 gap-x-4 gap-y-1 border-t border-slate-200 bg-white px-2 py-1.5 sm:grid-cols-2"
                aria-label={`第${rangeLabel}曲の回替わり組合せ`}
            >
                {combinations.map((combination) => {
                    const stage = stageById.get(combination.stageId);
                    const combinationContent = (
                        <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
                            {combination.variants.map((variant, index) => (
                                <Fragment key={variant.key}>
                                    {index > 0 ? <span className="text-slate-400">→</span> : null}
                                    <VariantRow
                                        variant={variant}
                                        onOpenSong={onOpenSong}
                                        showPerformer={Boolean(variantPerformer(variant))}
                                    />
                                </Fragment>
                            ))}
                        </div>
                    );
                    return (
                        <li key={combination.stageId} className="min-w-0 border-l border-slate-300 pl-2 text-[10px] leading-4">
                            <button
                                type="button"
                                onClick={() => onOpenStage(combination.stageId)}
                                className="block min-w-0 text-left text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-slate-900"
                            >
                                {stage ? [
                                    formatDateYmd(stage.date),
                                    formatTimeHm(stage.startTime),
                                    stage.venueName,
                                    stage.pattern?.trim(),
                                ].filter(Boolean).join(" ") : "公演情報なし"}
                            </button>
                            <div className="mt-0.5 text-xs">{combinationContent}</div>
                        </li>
                    );
                })}
            </ul>
            : null}
        </details>
    );
}

function SingleStageExceptionDetails({
    exception,
    stageById,
    onOpenStage,
    onOpenSong,
}: {
    exception: SingleStageException;
    stageById: Map<number, StageDetail>;
    onOpenStage: (stageId: number) => void;
    onOpenSong?: (songId: number) => void;
}) {
    const stage = stageById.get(exception.stageId);
    const stageLabel = stage
        ? [
            formatDateYmd(stage.date),
            formatTimeHm(stage.startTime),
            stage.venueName,
            stage.pattern?.trim(),
        ].filter(Boolean).join(" ")
        : "公演情報なし";

    return (
        <aside className="mx-3 mt-1 border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-slate-700 sm:mx-4">
            <p className="text-[10px] font-semibold tracking-wide text-amber-800">この公演のみ</p>
            <button
                type="button"
                onClick={() => onOpenStage(exception.stageId)}
                className="mt-0.5 text-left text-[11px] text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-slate-900"
            >
                {stageLabel}
            </button>
            <ul className="mt-1 space-y-0.5 border-t border-amber-200 pt-1">
                {exception.slots.flatMap(({ slot, exceptionVariants }) =>
                    exceptionVariants.map((variant) => (
                        <li key={`${slot.displayKey}:${variant.key}`} className="flex min-w-0 gap-1.5">
                            <span className="shrink-0 tabular-nums text-slate-500">{slot.displayOrder}</span>
                            <VariantRow
                                variant={variant}
                                onOpenSong={onOpenSong}
                                showPerformer={Boolean(variantPerformer(variant))}
                            />
                        </li>
                    )),
                )}
            </ul>
        </aside>
    );
}

function PerformanceStatisticsPanel({
    structure,
    stages,
    onOpenStage,
    onOpenSong,
    loadSongStageIds,
    loadStageSetlists,
    performanceTrends = [],
}: {
    structure: EventSetlistStructure;
    stages: StageDetail[];
    onOpenStage: (stageId: number) => void;
    onOpenSong?: (songId: number) => void;
    loadSongStageIds?: (songId: number) => Promise<number[]>;
    loadStageSetlists?: (stageId: number) => Promise<SetlistDetail[]>;
    performanceTrends?: EventSongPerformanceTrend[];
}) {
    const [selectedSongId, setSelectedSongId] = useState<number | null>(null);
    const [stageIds, setStageIds] = useState<number[]>([]);
    const [singleStageSetlists, setSingleStageSetlists] = useState<SetlistDetail[]>([]);
    const [singleStageLoading, setSingleStageLoading] = useState(false);
    const selectableStages = useMemo(
        () => stages.filter((stage) => stage.totalPerformances > 0),
        [stages],
    );
    const [selectedStageIds, setSelectedStageIds] = useState(() =>
        new Set(selectableStages.map((stage) => stage.stageId)),
    );
    const [isStageFilterOpen, setIsStageFilterOpen] = useState(false);
    const [sortBy, setSortBy] = useState<"performances" | "name">("performances");
    const selectedStageId = selectedStageIds.size === 1
        ? [...selectedStageIds][0] ?? null
        : null;
    const showSingleStageSetlist = Boolean(selectedStageId && loadStageSetlists);
    const stageById = useMemo(
        () => new Map(stages.map((stage) => [stage.stageId, stage])),
        [stages],
    );
    const trends = useMemo(() => {
        const source = performanceTrends.length > 0
            ? performanceTrends
            : structure.statistics.songs.map((song) => ({
                songId: song.songId,
                songName: song.songName,
                artistName: null,
                performedStageCount: song.performances,
                performanceCount: song.performances,
                stagePerformanceCounts: [],
            }));
        return source
            .map((song) => {
                const selectedCounts = song.stagePerformanceCounts.filter((item) =>
                    selectedStageIds.has(item.stageId),
                );
                const performedStageCount = song.stagePerformanceCounts.length > 0
                    ? selectedCounts.length
                    : selectedStageIds.size === stages.length
                        ? song.performedStageCount
                        : 0;
                const performanceCount = song.stagePerformanceCounts.length > 0
                    ? selectedCounts.reduce((total, item) => total + item.performanceCount, 0)
                    : performedStageCount > 0 ? song.performanceCount : 0;
                return { ...song, performedStageCount, performanceCount };
            })
            .filter((song) => song.performedStageCount > 0)
            .sort((left, right) => {
                if (sortBy === "name") return left.songName.localeCompare(right.songName, "ja");
                return right.performanceCount - left.performanceCount ||
                    right.performedStageCount - left.performedStageCount ||
                    left.songName.localeCompare(right.songName, "ja");
            });
    }, [performanceTrends, selectedStageIds, sortBy, stages.length, structure.statistics.songs]);
    const toggleStage = (stageId: number) => {
        setSelectedStageIds((current) => {
            const next = new Set(current);
            if (next.has(stageId)) next.delete(stageId);
            else next.add(stageId);
            return next;
        });
    };
    useEffect(() => {
        let cancelled = false;
        if (!selectedStageId || !loadStageSetlists) {
            return;
        }
        const load = async () => {
            if (cancelled) return;
            setSingleStageLoading(true);
            try {
                const rows = await loadStageSetlists(selectedStageId);
                if (!cancelled) {
                    setSingleStageSetlists(
                        [...rows].sort((left, right) =>
                            left.musicOrder - right.musicOrder || left.setlistId - right.setlistId,
                        ),
                    );
                }
            } catch {
                if (!cancelled) setSingleStageSetlists([]);
            } finally {
                if (!cancelled) setSingleStageLoading(false);
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, [loadStageSetlists, selectedStageId]);
    const showSongStages = async (songId: number) => {
        if (!loadSongStageIds) return;
        if (selectedSongId === songId) {
            setSelectedSongId(null);
            setStageIds([]);
            return;
        }
        setSelectedSongId(songId);
        setStageIds((await loadSongStageIds(songId)).filter((stageId) => selectedStageIds.has(stageId)));
    };
    return (
        <DetailPanel className="overflow-hidden">
            <div className="xl:grid xl:h-[34rem] xl:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="min-w-0 xl:flex xl:min-h-0 xl:flex-col">
                    <header className="px-3 py-3 sm:px-4 xl:shrink-0">
                        <div className="sm:flex sm:items-end sm:justify-between sm:gap-4">
                            <div className="min-w-0">
                                <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                                    <SetlistIcon className="h-3.5 w-3.5" />
                                    統計
                                    <span className="ml-1 font-medium text-slate-500">
                                        全 <strong className="font-black tabular-nums text-slate-900">{showSingleStageSetlist ? singleStageSetlists.length : trends.length}</strong> 曲
                                    </span>
                                </h2>
                            </div>
                            <div className="mt-2 grid grid-cols-2 items-center gap-2 sm:mt-0 sm:flex sm:shrink-0">
                                {!showSingleStageSetlist ? <label className="min-w-0">
                                    <select
                                        aria-label="並べ替え"
                                        value={sortBy}
                                        onChange={(event) => setSortBy(event.target.value as typeof sortBy)}
                                        className="h-8 w-full border border-slate-400 bg-white px-2 text-xs font-semibold text-slate-700 sm:w-auto"
                                    >
                                        <option value="performances">披露回数順</option>
                                        <option value="name">曲名順</option>
                                    </select>
                                </label> : null}
                                <div className="min-w-0 xl:hidden">
                                    <button
                                        type="button"
                                        onClick={() => setIsStageFilterOpen(true)}
                                        aria-haspopup="dialog"
                                        aria-label={`公演を選ぶ（${selectedStageIds.size}公演を選択中）`}
                                        className="inline-flex h-8 w-full items-center justify-between gap-1 border border-slate-500 bg-white px-2 text-xs font-semibold text-slate-700 hover:border-slate-800 hover:text-slate-950 sm:w-auto"
                                    >
                                        <FilterIcon className="h-3.5 w-3.5 shrink-0" />
                                        <span className="truncate">公演を選ぶ</span>
                                        <span className="shrink-0 border-l border-slate-300 pl-1.5 tabular-nums text-slate-500">{selectedStageIds.size}公演</span>
                                        <ChevronDownIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                    </button>
                                </div>
                            </div>
                        </div>
                        {structure.publicNote ? <p className="mt-2 text-[11px] leading-4 text-slate-500">{structure.publicNote}</p> : null}
                    </header>
                    <ol className="border-t border-slate-300 px-3 sm:px-4 xl:min-h-0 xl:flex-1 xl:overflow-y-auto">
                        {showSingleStageSetlist && singleStageLoading ? (
                            <li className="py-3 text-xs text-slate-500">セットリストを読み込み中...</li>
                        ) : null}
                        {showSingleStageSetlist && !singleStageLoading ? singleStageSetlists.map((entry) => (
                            <li key={entry.setlistId} className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-x-2 border-b border-slate-200 py-1.5 text-xs last:border-b-0">
                                <span className="text-right tabular-nums text-slate-400">{entry.musicOrder}</span>
                                <div className="flex min-w-0 items-baseline gap-1">
                                    {onOpenSong ? (
                                        <button type="button" onClick={() => onOpenSong(entry.songId)} title={entry.songName} className="min-w-0 truncate text-left font-semibold text-slate-900 hover:underline">{entry.songName}</button>
                                    ) : (
                                        <span title={entry.songName} className="min-w-0 truncate font-semibold text-slate-900">{entry.songName}</span>
                                    )}
                                    {entry.artistName ? <span className="hidden shrink-0 text-slate-500 2xl:inline" title={entry.artistName}>/ {entry.artistName}</span> : null}
                                </div>
                            </li>
                        )) : null}
                        {!showSingleStageSetlist ? trends.map((song) => (
                    <li key={song.songId} className="border-b border-slate-200 py-1.5 text-xs last:border-b-0">
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2">
                            <div className="flex min-w-0 items-baseline gap-1">
                                {onOpenSong ? (
                                    <button
                                        type="button"
                                        onClick={() => onOpenSong(song.songId)}
                                        title={song.songName}
                                        className="min-w-0 truncate text-left font-semibold text-slate-900 hover:underline"
                                    >
                                        {song.songName}
                                    </button>
                                ) : (
                                    <span title={song.songName} className="min-w-0 truncate font-semibold text-slate-900">
                                        {song.songName}
                                    </span>
                                )}
                                {song.artistName ? (
                                    <span className="hidden shrink-0 text-slate-500 2xl:inline" title={song.artistName}>
                                        / {song.artistName}
                                    </span>
                                ) : null}
                            </div>
                            <div className="flex items-center gap-1 whitespace-nowrap text-right">
                                <span className="tabular-nums text-[11px] text-slate-600">{song.performedStageCount}公演 / {song.performanceCount}回</span>
                                {loadSongStageIds ? (
                                    <button
                                        type="button"
                                        aria-label="該当公演を表示"
                                        aria-expanded={selectedSongId === song.songId}
                                        title="該当公演を表示"
                                        onClick={() => void showSongStages(song.songId)}
                                        className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                    >
                                        <ChevronDownIcon
                                            className={`h-3 w-3 transition-transform ${
                                                selectedSongId === song.songId ? "rotate-180" : ""
                                            }`}
                                        />
                                    </button>
                                ) : null}
                            </div>
                        </div>
                        {selectedSongId === song.songId ? (
                            <ul className="col-span-2 mt-1 grid gap-x-4 gap-y-0.5 border-l border-slate-300 pl-2 text-[10px] leading-4 text-slate-500 sm:grid-cols-2">
                                {stageIds.map((stageId) => {
                                    const stage = stageById.get(stageId);
                                    const label = stage
                                        ? [
                                            `${formatDateYmd(stage.date)} 開演 ${formatTimeHm(stage.startTime)}`,
                                            stage.venueName,
                                            stage.pattern?.trim(),
                                        ]
                                            .filter(Boolean)
                                            .join(" / ")
                                        : `公演 ${stageId}`;
                                    return (
                                        <li key={stageId}>
                                            <button
                                                type="button"
                                                onClick={() => onOpenStage(stageId)}
                                                className="text-left underline decoration-slate-300 underline-offset-2 hover:text-slate-900"
                                            >
                                                {label}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        ) : null}
                    </li>
                        )) : null}
                    </ol>
            </div>
            <StageFilterSidebar
                stages={selectableStages}
                selectedStageIds={selectedStageIds}
                onToggleStage={toggleStage}
                onSelectAll={() => setSelectedStageIds(new Set(selectableStages.map((stage) => stage.stageId)))}
                onClearAll={() => setSelectedStageIds(new Set())}
                onSelectOnly={(stageId) => setSelectedStageIds(new Set([stageId]))}
            />
            </div>
            <StageFilterDialog
                open={isStageFilterOpen}
                stages={selectableStages}
                selectedStageIds={selectedStageIds}
                onToggleStage={toggleStage}
                onSelectAll={() => setSelectedStageIds(new Set(selectableStages.map((stage) => stage.stageId)))}
                onClearAll={() => setSelectedStageIds(new Set())}
                onSelectOnly={(stageId) => setSelectedStageIds(new Set([stageId]))}
                onClose={() => setIsStageFilterOpen(false)}
            />
        </DetailPanel>
    );
}

function StageFilterSidebar({
    stages,
    selectedStageIds,
    onToggleStage,
    onSelectAll,
    onClearAll,
    onSelectOnly,
}: {
    stages: StageDetail[];
    selectedStageIds: Set<number>;
    onToggleStage: (stageId: number) => void;
    onSelectAll: () => void;
    onClearAll: () => void;
    onSelectOnly: (stageId: number) => void;
}) {
    return (
        <aside className="hidden min-h-0 border-l-2 border-slate-800 xl:flex xl:flex-col">
            <header className="shrink-0 border-b-2 border-slate-800 px-3 py-3">
                <h3 className="text-xs font-bold text-slate-900">集計対象の公演</h3>
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                    <span className="tabular-nums text-slate-500">{selectedStageIds.size} / {stages.length} 公演</span>
                    <button
                        type="button"
                        onClick={selectedStageIds.size === stages.length ? onClearAll : onSelectAll}
                        className="font-semibold text-slate-700 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-800"
                    >
                        {selectedStageIds.size === stages.length ? "すべて解除" : "すべて選択"}
                    </button>
                </div>
            </header>
            <div className="min-h-0 flex-1 divide-y divide-slate-200 overflow-y-auto">
                {stages.map((stage) => (
                    <div key={stage.stageId} className={`flex min-w-0 items-center gap-2 px-3 py-2 text-[11px] transition-colors ${selectedStageIds.has(stage.stageId) ? "bg-slate-50 text-slate-900" : "text-slate-600 hover:bg-slate-50"}`}>
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                            <input type="checkbox" checked={selectedStageIds.has(stage.stageId)} onChange={() => onToggleStage(stage.stageId)} className="h-3.5 w-3.5 shrink-0 accent-slate-900" />
                            <span className="w-6 shrink-0 font-semibold tabular-nums text-slate-500">#{stage.eventStageNumber ?? "-"}</span>
                            <span className="min-w-0 truncate">{formatDateYmd(stage.date)} {stage.venueName}{stage.pattern?.trim() ? ` / ${stage.pattern.trim()}` : ""}</span>
                        </label>
                        <button type="button" onClick={() => onSelectOnly(stage.stageId)} aria-label={`${stage.venueName}の公演だけを選択`} title="この公演だけを選択" className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-slate-400 hover:bg-slate-200 hover:text-slate-900"><ViewfinderCircleIcon className="h-3.5 w-3.5" /></button>
                    </div>
                ))}
            </div>
        </aside>
    );
}

function StageFilterDialog({
    open,
    stages,
    selectedStageIds,
    onToggleStage,
    onSelectAll,
    onClearAll,
    onSelectOnly,
    onClose,
}: {
    open: boolean;
    stages: StageDetail[];
    selectedStageIds: Set<number>;
    onToggleStage: (stageId: number) => void;
    onSelectAll: () => void;
    onClearAll: () => void;
    onSelectOnly: (stageId: number) => void;
    onClose: () => void;
}) {
    useEffect(() => {
        if (!open) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [onClose, open]);

    if (!open) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-950/30 sm:items-center sm:justify-center" role="presentation" onMouseDown={onClose}>
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="stage-filter-title"
                className="max-h-[min(42rem,100dvh)] w-full max-w-2xl overflow-hidden border-2 border-slate-800 bg-white shadow-[5px_5px_0_rgba(15,23,42,0.8)]"
                onMouseDown={(event) => event.stopPropagation()}
            >
                <header className="flex items-center justify-between gap-3 border-b-2 border-slate-800 px-4 py-3 sm:px-5">
                    <div className="min-w-0">
                        <h3 id="stage-filter-title" className="text-sm font-bold text-slate-900">集計対象の公演</h3>
                        <p className="mt-0.5 text-[11px] text-slate-500">{selectedStageIds.size} / {stages.length} 公演を選択中</p>
                    </div>
                    <button type="button" onClick={onClose} aria-label="閉じる" title="閉じる" className="inline-flex h-9 w-9 shrink-0 items-center justify-center text-slate-500 hover:text-slate-950"><XIcon className="h-5 w-5" /></button>
                </header>
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-2 sm:px-5">
                    <span className="text-[11px] text-slate-500">複数選択できます</span>
                    <button
                        type="button"
                        onClick={selectedStageIds.size === stages.length ? onClearAll : onSelectAll}
                        className="text-xs font-semibold text-slate-700 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-800"
                    >
                        {selectedStageIds.size === stages.length ? "すべて解除" : "すべて選択"}
                    </button>
                </div>
                <div className="max-h-[calc(min(42rem,100dvh)-8.5rem)] overflow-y-auto">
                    <div className="divide-y divide-slate-200">
                        {stages.map((stage) => (
                            <div key={stage.stageId} className={`flex min-w-0 items-center gap-3 px-4 py-2.5 text-xs transition-colors sm:px-5 ${selectedStageIds.has(stage.stageId) ? "bg-slate-50 text-slate-900" : "bg-white text-slate-600 hover:bg-slate-50"}`}>
                                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                                    <input type="checkbox" checked={selectedStageIds.has(stage.stageId)} onChange={() => onToggleStage(stage.stageId)} className="h-3.5 w-3.5 shrink-0 accent-slate-900" />
                                    <span className="w-8 shrink-0 font-semibold tabular-nums text-slate-500">#{stage.eventStageNumber ?? "-"}</span>
                                    <span className="w-20 shrink-0 tabular-nums text-slate-500">{formatDateYmd(stage.date)}</span>
                                    <span className="min-w-0 truncate font-medium">{stage.venueName}</span>
                                    {stage.pattern?.trim() ? <span className="hidden shrink-0 text-slate-500 sm:inline">{stage.pattern.trim()}</span> : null}
                                </label>
                                <button type="button" onClick={() => onSelectOnly(stage.stageId)} aria-label={`${stage.venueName}の公演だけを選択`} title="この公演だけを選択" className="inline-flex h-7 w-7 shrink-0 items-center justify-center text-slate-400 hover:bg-slate-200 hover:text-slate-900"><ViewfinderCircleIcon className="h-4 w-4" /></button>
                            </div>
                        ))}
                    </div>
                </div>
            </section>
        </div>
    );
}

function ProgramTabs({
    programs,
    selectedKey,
    onSelect,
}: {
    programs: EventSetlistProgram[];
    selectedKey: string;
    onSelect: (key: string) => void;
}) {
    return (
        <div
            className="flex gap-3 overflow-x-auto border-t border-slate-200 px-3 sm:px-4"
            aria-label="セットリストの種類"
        >
            {programs.map((program) => {
                const selected = program.key === selectedKey;
                return (
                    <button
                        key={program.key}
                        type="button"
                        onClick={() => onSelect(program.key)}
                        aria-pressed={selected}
                        className={`shrink-0 border-b-2 py-1.5 text-xs font-semibold transition-colors ${
                            selected
                                ? "border-slate-900 text-slate-900"
                                : "border-transparent text-slate-500 hover:text-slate-800"
                        }`}
                    >
                        {program.label}
                    </button>
                );
            })}
        </div>
    );
}

function VariantRow({
    variant,
    onOpenSong,
    showPerformer,
}: {
    variant: EventSetlistVariant | undefined;
    onOpenSong?: (songId: number) => void;
    showPerformer: boolean;
}) {
    if (!variant) return null;
    const performer = variantPerformer(variant);

    return (
        <div className="min-w-0 text-xs leading-4">
            <p className="min-w-0 break-words text-slate-900">
                {onOpenSong ? (
                    <button
                        type="button"
                        onClick={() => onOpenSong(variant.songId)}
                        className="font-semibold hover:underline"
                    >
                        {variant.songName}
                    </button>
                ) : (
                    <span className="font-semibold">{variant.songName}</span>
                )}
                {showPerformer && performer ? (
                    <>
                        <span className="text-slate-500"> / </span>
                        <span className="text-slate-500">{performer}</span>
                    </>
                ) : null}
            </p>
        </div>
    );
}
