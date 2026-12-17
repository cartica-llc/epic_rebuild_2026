// ─── components/projects_page/projectsList/ProjectsList_SingleFilters.ts ─────


type LookupOption = { id: number; name: string };

export interface LookupData {
    investmentAreas: LookupOption[];
    projectTypes: LookupOption[];
    developmentStages: LookupOption[];
    projectStatuses: string[];
    programAdmins: LookupOption[];
    businessClassifications: LookupOption[];
    investmentProgramPeriods: LookupOption[];
    cpucProceedings: LookupOption[];
    utilityServiceAreas: LookupOption[];
    assemblyDistricts: LookupOption[];
    senateDistricts: LookupOption[];
    leadCompanies: LookupOption[];
}

export interface FilterValues {
    investmentAreaId: string;
    projectTypeId: string;
    developmentStageId: string;
    status: string;
    programAdminId: string;
    investmentPeriodId: string;
    cpucProceedingId: string;
    businessClassId: string;
    utilityServiceId: string;
    assemblyDistrictId: string;
    senateDistrictId: string;
    leadCompanyId: string;
    contractMin: string;
    contractMax: string;
    disadvantaged: boolean;
    lowIncome: boolean;
    communityBenefits: boolean;
    inactiveFilter: string;
}

export const defaultFilters: FilterValues = {
    investmentAreaId: '',
    projectTypeId: '',
    developmentStageId: '',
    status: '',
    programAdminId: '',
    investmentPeriodId: '',
    cpucProceedingId: '',
    businessClassId: '',
    utilityServiceId: '',
    assemblyDistrictId: '',
    senateDistrictId: '',
    leadCompanyId: '',
    contractMin: '',
    contractMax: '',
    disadvantaged: false,
    lowIncome: false,
    communityBenefits: false,
    inactiveFilter: '',
};

export function countActiveFilters(f: FilterValues): number {
    return Object.entries(f).filter(([, v]) =>
        typeof v === 'boolean' ? v : typeof v === 'string' && v !== ''
    ).length;
}

export function filtersToParams(f: FilterValues): Record<string, string> {
    const p: Record<string, string> = {};
    if (f.investmentAreaId) p.investmentAreaId = f.investmentAreaId;
    if (f.projectTypeId) p.projectTypeId = f.projectTypeId;
    if (f.developmentStageId) p.developmentStageId = f.developmentStageId;
    if (f.status) p.status = f.status;
    if (f.programAdminId) p.programAdminId = f.programAdminId;
    if (f.investmentPeriodId) p.investmentPeriodId = f.investmentPeriodId;
    if (f.cpucProceedingId) p.cpucProceedingId = f.cpucProceedingId;
    if (f.businessClassId) p.businessClassId = f.businessClassId;
    if (f.utilityServiceId) p.utilityServiceId = f.utilityServiceId;
    if (f.assemblyDistrictId) p.assemblyDistrictId = f.assemblyDistrictId;
    if (f.senateDistrictId) p.senateDistrictId = f.senateDistrictId;
    if (f.leadCompanyId) p.leadCompanyId = f.leadCompanyId;
    if (f.contractMin) p.contractMin = f.contractMin;
    if (f.contractMax) p.contractMax = f.contractMax;
    if (f.disadvantaged) p.disadvantaged = '1';
    if (f.lowIncome) p.lowIncome = '1';
    if (f.communityBenefits) p.communityBenefits = '1';
    if (f.inactiveFilter) p.inactiveFilter = f.inactiveFilter;
    return p;
}

export function getActiveFilterLabels(
    f: FilterValues,
    lookups: LookupData | null
): { key: keyof FilterValues; label: string; value: string }[] {
    const items: { key: keyof FilterValues; label: string; value: string }[] = [];
    const findName = (list: LookupOption[] | undefined, id: string) =>
        list?.find((o) => String(o.id) === id)?.name ?? id;
    if (f.investmentAreaId) items.push({ key: 'investmentAreaId', label: 'Investment Area', value: findName(lookups?.investmentAreas, f.investmentAreaId) });
    if (f.projectTypeId) items.push({ key: 'projectTypeId', label: 'Project Type', value: findName(lookups?.projectTypes, f.projectTypeId) });
    if (f.developmentStageId) items.push({ key: 'developmentStageId', label: 'Development Stage', value: findName(lookups?.developmentStages, f.developmentStageId) });
    if (f.status) items.push({ key: 'status', label: 'Status', value: f.status });
    if (f.programAdminId) items.push({ key: 'programAdminId', label: 'Program Admin', value: findName(lookups?.programAdmins, f.programAdminId) });
    if (f.investmentPeriodId) items.push({ key: 'investmentPeriodId', label: 'Investment Period', value: findName(lookups?.investmentProgramPeriods, f.investmentPeriodId) });
    if (f.cpucProceedingId) items.push({ key: 'cpucProceedingId', label: 'CPUC Proceeding', value: findName(lookups?.cpucProceedings, f.cpucProceedingId) });
    if (f.businessClassId) items.push({ key: 'businessClassId', label: 'Business Class', value: findName(lookups?.businessClassifications, f.businessClassId) });
    if (f.utilityServiceId) items.push({ key: 'utilityServiceId', label: 'Utility Service', value: findName(lookups?.utilityServiceAreas, f.utilityServiceId) });
    if (f.assemblyDistrictId) items.push({ key: 'assemblyDistrictId', label: 'Assembly District', value: findName(lookups?.assemblyDistricts, f.assemblyDistrictId) });
    if (f.senateDistrictId) items.push({ key: 'senateDistrictId', label: 'Senate District', value: findName(lookups?.senateDistricts, f.senateDistrictId) });
    if (f.leadCompanyId) items.push({ key: 'leadCompanyId', label: 'Project Lead', value: findName(lookups?.leadCompanies, f.leadCompanyId) });
    if (f.contractMin) items.push({ key: 'contractMin', label: 'Min Contract', value: f.contractMin });
    if (f.contractMax) items.push({ key: 'contractMax', label: 'Max Contract', value: f.contractMax });
    if (f.disadvantaged) items.push({ key: 'disadvantaged', label: 'Disadvantaged', value: 'Yes' });
    if (f.lowIncome) items.push({ key: 'lowIncome', label: 'Low Income', value: 'Yes' });
    if (f.communityBenefits) items.push({ key: 'communityBenefits', label: 'Community Benefits', value: 'Yes' });
    return items;
}