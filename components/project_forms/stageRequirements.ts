// ─── components/project_forms/stageRequirements.ts ───────────────────

import { AUDIT_REQUIREMENTS } from '@/components/dashboard/compliance/auditRequirements';
import {
    applicableStages,
    firstAnnualDueDate,
    formatDate,
} from '@/components/dashboard/compliance/helpers';
import type {
    Cadence,
    FieldDef,
    StageDef,
    StageName,
} from '@/components/dashboard/compliance/types';

import type { ProjectFormData, QuarterFormState, QuarterInput } from './types';

// ─── Stage definitions (shared with the compliance tracker) ──────────

export type StageField = FieldDef;
export type Stage = StageDef;

export const STAGE_REQUIREMENTS: Stage[] = AUDIT_REQUIREMENTS;

/** Same rule as the compliance tracker: required unless explicitly marked false. */
function isRequired(f: StageField): boolean {
    return f.required !== false;
}

// ─── Finance helpers ─────────────────────────────────────────────────

type QuarterKey = keyof QuarterFormState;

function newestQuarter(data: ProjectFormData): QuarterInput | null {
    const quarters = Array.isArray(data.quarters) ? data.quarters : [];
    if (quarters.length === 0) return null;
    return [...quarters].sort(
        (a, b) => (b.reportingYear * 4 + b.reportingQuarter) - (a.reportingYear * 4 + a.reportingQuarter),
    )[0];
}

function financeValue(data: ProjectFormData, key: QuarterKey): string {
    const q = newestQuarter(data);
    const raw = q ? q[key] : data[key];
    return String(raw ?? '').trim();
}

function toNumber(v: string): number | null {
    if (!v) return null;
    const n = parseFloat(v.replace(/[$,]/g, ''));
    return Number.isFinite(n) ? n : null;
}

function financeFilled(data: ProjectFormData, key: QuarterKey): boolean {
    return toNumber(financeValue(data, key)) !== null;
}

function matchFundingSplitValue(data: ProjectFormData): number | null {
    return toNumber(String(data.matchFundingSplit ?? '').trim());
}

/**
 * Match Funding counts as recorded when an amount is entered (a typed $0
 * counts) or, for older projects loaded in edit mode, when a split exists.
 * Same rule as the compliance loader.
 */
function matchFundingRecorded(data: ProjectFormData): boolean {
    return financeFilled(data, 'matchFunding') || matchFundingSplitValue(data) !== null;
}

/**
 * Does the project have any match funding? Amount > 0, or (no amount and)
 * legacy split > 0. Blank and $0 both mean "no match funding".
 * Same rule as hasMatchFunding() in the compliance loader.
 */
function hasMatchFunding(data: ProjectFormData): boolean {
    const amount = toNumber(financeValue(data, 'matchFunding'));
    if (amount !== null) return amount > 0;
    const split = matchFundingSplitValue(data);
    return split !== null && split > 0;
}


type FieldMapping = {
    formKeys: (keyof ProjectFormData)[];
    mode: 'all' | 'any';
    check?: (data: ProjectFormData) => boolean;
};

export const STAGE_KEY_TO_FORM: Record<string, FieldMapping> = {
    // ── Entry ──
    PROJECT_NAME:               { formKeys: ['projectName'], mode: 'all' },
    PROJECT_NUMBER:             { formKeys: ['projectNumber'], mode: 'all' },
    PROJECT_STATUS:             { formKeys: ['projectStatus'], mode: 'all' },
    PROJECT_LEAD:               { formKeys: ['leadCompanyId'], mode: 'all' },
    PROJECT_LEAD_CONTACT:       { formKeys: ['contactFirstName', 'contactLastName', 'contactEmail'], mode: 'all' },
    EPIC_PERIOD:                { formKeys: ['investmentPeriodId'], mode: 'all' },
    INVESTMENT_AREAS:           { formKeys: ['investmentAreaIds'], mode: 'any' },
    PROGRAM_ADMIN:              { formKeys: ['programAdminId'], mode: 'all' },
    PROJECT_TYPE:               { formKeys: ['projectTypeId'], mode: 'all' },
    ADMIN_PROJECT_MANAGER:      { formKeys: ['contactFirstName', 'contactLastName', 'contactEmail', 'cecMgrFirstName', 'cecMgrLastName', 'cecMgrEmail'], mode: 'any' },
    ASSEMBLY_DISTRICT:          { formKeys: ['assemblyDistrictBeforeId', 'assemblyDistrictAfterId'], mode: 'any' },
    SENATE_DISTRICT:            { formKeys: ['senateDistrictBeforeId', 'senateDistrictAfterId'], mode: 'any' },
    CLASSIFICATION_OF_BUSINESS: { formKeys: ['businessClassificationIds'], mode: 'any' },
    UTILITY_SERVICE_AREA:       { formKeys: ['utilityServiceAreaIds'], mode: 'any' },

    // ── Active ──
    PROJECT_AWARD_DATE:           { formKeys: ['projectAwardDate'], mode: 'all' },
    PROJECT_START_DATE:           { formKeys: ['startDate'], mode: 'all' },
    SUMMARY_PROJECT_DESCRIPTION:  { formKeys: ['projectSummary'], mode: 'all' },
    DETAILED_PROJECT_DESCRIPTION: { formKeys: ['detailedDescription'], mode: 'all' },
    DELIVERABLES:                 { formKeys: ['deliverables'], mode: 'all' },
    STATE_POLICY_SUPPORT_TEXT:    { formKeys: ['statePolicySupport'], mode: 'all' },
    TECHNICAL_BARRIERS:           { formKeys: ['technicalBarriers'], mode: 'all' },
    MARKET_BARRIERS:              { formKeys: ['marketBarriers'], mode: 'all' },
    KEY_INNOVATIONS:              { formKeys: ['keyInnovations'], mode: 'all' },
    GETTING_TO_SCALE:             { formKeys: ['gettingToScale'], mode: 'all' },
    PROJECTED_PROJECT_BENEFITS:   { formKeys: ['projectedProjectBenefits'], mode: 'all' },
    COMMITED_FUNDING_AMT:         { formKeys: ['committedFundingAmt'], mode: 'all', check: (d) => financeFilled(d, 'committedFundingAmt') },
    FUNDS_EXPENDED_TO_DATE:       { formKeys: ['fundsExpended'], mode: 'all', check: (d) => financeFilled(d, 'fundsExpended') },
    LEVERAGED_FUNDS:              { formKeys: ['leveragedFunds'], mode: 'all', check: (d) => financeFilled(d, 'leveragedFunds') },
    MATCH_FUNDING:                { formKeys: ['matchFunding'], mode: 'all', check: matchFundingRecorded },

    // ── After 1st Annual ──
    PROJECT_END_DATE:              { formKeys: ['endDate'], mode: 'all' },
    PROJECT_GOALS:                 { formKeys: ['projectSummary'], mode: 'all' },  // goals live in the summary
    POLICY_REGULATORY_BARRIERS:    { formKeys: ['policyAndRegulatoryBarriers'], mode: 'all' },
    PROJECT_UPDATE:                { formKeys: ['projectUpdate'], mode: 'all' },
    ENCUMBERED_FUNDING_AMT:        { formKeys: ['encumberedFunding'], mode: 'all', check: (d) => financeFilled(d, 'encumberedFunding') },
    CONTRACT_AMOUNT:               { formKeys: ['contractAmount'], mode: 'all', check: (d) => financeFilled(d, 'contractAmount') },
    ADMIN_OVERHEAD_COST:           { formKeys: ['adminAndOverheadCost'], mode: 'all', check: (d) => financeFilled(d, 'adminAndOverheadCost') },
    TOTAL_MATCH_FUNDING:           { formKeys: ['matchFunding'], mode: 'all', check: matchFundingRecorded },
    // Required only when the project has match funding > $0 (Andrew, Nov 3 2026).
    MATCH_FUNDING_PARTNERS:        {
        formKeys: ['matchFundingPartnerIds'],
        mode: 'any',
        check: (d) =>
            !hasMatchFunding(d) ||
            (Array.isArray(d.matchFundingPartnerIds) && d.matchFundingPartnerIds.length > 0),
    },
    PROJECT_PARTNERS:              { formKeys: ['partnerCompanyIds'], mode: 'any' },
    DEVELOPMENT_STAGES:            { formKeys: ['developmentStageIds'], mode: 'any' },
    CPUC_PROCEEDINGS:              { formKeys: ['cpucProceedingIds'], mode: 'any' },
    CPUC_DACLI:                    { formKeys: ['cpucDac', 'cpucLi'], mode: 'any' },
    COMMUNITY_BENEFITS:            { formKeys: ['communityBenefits'], mode: 'all' },
    CYBER_SECURITY_CONSIDERATIONS: { formKeys: ['cyberSecurityConsiderations'], mode: 'all' },
    ENERGY_EFFICIENCY_WORKPAPER:   { formKeys: ['isEnergyEfficiencyWorkpaperProduced'], mode: 'all' },
    ELEC_RELIABILITY_IMPACTS:      { formKeys: ['electricitySystemReliabilityImpact'], mode: 'all' },
    ELEC_SAFETY_IMPACTS:           { formKeys: ['electricitySystemSafetyImpact'], mode: 'all' },

    // ── Closeout ──
    // A report picked for upload counts — it is uploaded right after save.
    FINAL_REPORT_URL:               {
        formKeys: ['finalReportUrl'],
        mode: 'all',
        check: (d) =>
            Boolean(d.pendingReportFile) ||
            (!d.reportMarkedForDeletion && String(d.finalReportUrl ?? '').trim() !== ''),
    },
    KEY_LEARNINGS:                  { formKeys: ['keyLearnings'], mode: 'all' },
    SCALABILITY:                    { formKeys: ['scalability'], mode: 'all' },
    STANDARDS:                      { formKeys: ['standards'], mode: 'all' },
    CONFIDENTIAL_INFO_CATEGORIES:   { formKeys: ['confidentialInformationCategoryIds'], mode: 'any' },
    CYBERSECURITY_NARRATIVE:        { formKeys: ['cyberSecurityNarrative'], mode: 'all' },
    GHG_IMPACTS:                    { formKeys: ['ghgImpacts'], mode: 'all' },
    ENVIRONMENTAL_IMPACT_NON_GHG:   { formKeys: ['environmentalImpactNonGhg'], mode: 'all' },
    RATEPAYER_BENEFITS:             { formKeys: ['ratepayersBenefits'], mode: 'all' },
    COMMUNITY_BENEFITS_DESC:        { formKeys: ['communityBenefitsDesc'], mode: 'all' },
    ENERGY_IMPACTS:                 { formKeys: ['energyImpact'], mode: 'all' },
    INFRASTRUCTURE_COST_REDUCTIONS: { formKeys: ['infrastructureCostReductions'], mode: 'all' },
    OTHER_IMPACTS:                  { formKeys: ['otherImpacts'], mode: 'all' },
    INFORMATION_DISSEMINATION:      { formKeys: ['informationDissemination'], mode: 'all' },
};

// ─── Check whether a single form field is "filled" ───────────────────

function isFieldFilled(data: ProjectFormData, key: keyof ProjectFormData): boolean {
    const val = data[key];
    if (val === null || val === undefined) return false;
    if (typeof val === 'boolean') return true;            // booleans are always "set" (false is valid)
    if (typeof val === 'string') return val.trim() !== '';
    if (typeof val === 'number') return true;             // any numeric ID counts
    if (Array.isArray(val)) return val.length > 0;
    if (typeof val === 'object' && 'name' in val) return true; // image object
    return false;
}

// ─── Check whether a compliance field is satisfied ───────────────────

export function isStageFieldFilled(data: ProjectFormData, stageKey: string): boolean {
    const mapping = STAGE_KEY_TO_FORM[stageKey];
    if (!mapping) return false;
    if (mapping.check) return mapping.check(data);
    const { formKeys, mode } = mapping;
    if (mode === 'any') {
        return formKeys.some((k) => isFieldFilled(data, k));
    }
    return formKeys.every((k) => isFieldFilled(data, k));
}

// ─── Stage timing (same rules as the compliance tracker) ─────────────

function parseDate(v: string): Date | null {
    if (!v || !v.trim()) return null;
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
}

function pendingNoteFor(stage: StageName, startDate: Date | null): string {
    if (stage === 'After 1st Annual') {
        return startDate
            ? `Due ${formatDate(firstAnnualDueDate(startDate))}`
            : 'Due date needs a start date';
    }
    if (stage === 'Closeout') return 'Due once completed';
    return 'Not due yet';
}

// ─── Compute per-stage progress ──────────────────────────────────────

export interface StageFieldProgress {
    key: string;
    label: string;
    cadence: Cadence;
    filled: boolean;
}

export interface StageProgress {
    stage: StageName;
    description: string;
    /** Required fields in this stage. */
    total: number;
    /** Required fields filled. */
    filled: number;
    percent: number;
    fields: StageFieldProgress[];
    /** Whether this stage counts toward compliance right now. */
    applies: boolean;
    /** For a stage that doesn't apply yet: when it will (e.g. "Due Jun 1, 2027"). */
    pendingNote: string | null;
}

export function computeStageProgress(data: ProjectFormData, today: Date = new Date()): StageProgress[] {
    const startDate = parseDate(String(data.startDate ?? ''));
    const applicable = new Set<StageName>(
        applicableStages(String(data.projectStatus ?? ''), startDate, today),
    );

    return STAGE_REQUIREMENTS.map((s) => {
        const fields: StageFieldProgress[] = s.fields.filter(isRequired).map((f) => ({
            key: f.key,
            label: f.label,
            cadence: f.cadence,
            filled: isStageFieldFilled(data, f.key),
        }));
        const filled = fields.filter((f) => f.filled).length;
        const applies = applicable.has(s.stage);

        return {
            stage: s.stage,
            description: s.description,
            total: fields.length,
            filled,
            percent: fields.length > 0 ? Math.round((filled / fields.length) * 100) : 0,
            fields,
            applies,
            pendingNote: applies ? null : pendingNoteFor(s.stage, startDate),
        };
    });
}

// ─── Headline progress: only the stages that are due now ─────────────

export interface DueSummary {
    filled: number;
    total: number;
    percent: number;
}

export function summarizeDueProgress(progress: StageProgress[]): DueSummary {
    const due = progress.filter((s) => s.applies);
    const total = due.reduce((sum, s) => sum + s.total, 0);
    const filled = due.reduce((sum, s) => sum + s.filled, 0);
    return {
        filled,
        total,
        percent: total > 0 ? Math.round((filled / total) * 100) : 100,
    };
}

// ─── Get the set of Entry-stage form field keys (for required markers) ──

export function getEntryRequiredFormKeys(): Set<keyof ProjectFormData> {
    const entryStage = STAGE_REQUIREMENTS.find((s) => s.stage === 'Entry');
    if (!entryStage) return new Set();
    const keys = new Set<keyof ProjectFormData>();
    for (const field of entryStage.fields.filter(isRequired)) {
        const mapping = STAGE_KEY_TO_FORM[field.key];
        if (mapping) {
            for (const k of mapping.formKeys) keys.add(k);
        }
    }
    return keys;
}


export function validateEntryStage(data: ProjectFormData): string[] {
    const entryStage = STAGE_REQUIREMENTS.find((s) => s.stage === 'Entry');
    if (!entryStage) return [];
    return entryStage.fields
        .filter(isRequired)
        .filter((f) => !isStageFieldFilled(data, f.key))
        .map((f) => f.label);
}


if (process.env.NODE_ENV !== 'production') {
    const unmapped = STAGE_REQUIREMENTS
        .flatMap((s) => s.fields)
        .filter((f) => !STAGE_KEY_TO_FORM[f.key])
        .map((f) => f.key);
    if (unmapped.length > 0) {
        console.warn(
            `[stageRequirements] Compliance fields with no form mapping: ${unmapped.join(', ')}`,
        );
    }
}