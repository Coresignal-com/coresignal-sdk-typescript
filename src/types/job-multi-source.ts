// Generated from the public Coresignal API specification. Do not edit.

export interface CompanyIdsItem {
  li_company_id?: string | number | null;
  gd_company_id?: string | number | null;
  ind_company_id?: string | number | null;
}

export interface CompanyLocationItem {
  location_address?: string | null;
  is_primary?: number | null;
}

export interface CompanyTechnologyItem {
  technology?: string | null;
  first_verified_at?: string | null;
  last_verified_at?: string | null;
}

export interface JobSourceItem {
  source_id?: string | number | null;
  source?: string | null;
  updated_at?: string | null;
  url?: string | null;
  status?: string | null;
}

export interface MultiSourceJobPreview {
  id?: number;
  created_at?: string | null;
  title?: string | null;
  location?: string | null;
  company_name?: string | null;
  _score?: number;
}

export interface MultiSourceJobResponseModel {
  id?: number | null;
  job_id_expired?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  date_posted?: string | null;
  valid_through?: string | null;
  status?: number | null;
  location?: string | null;
  country?: string | null;
  city?: string | null;
  state?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  title?: string | null;
  description?: string | null;
  department?: string | null;
  management_level?: string | null;
  is_decision_maker?: boolean | null;
  seniority?: string | null;
  functions?: string[] | null;
  external_url?: string | null;
  recruiter?: RecruiterItem | null;
  applicants_count?: string | null;
  employment_type?: string[] | null;
  job_sources?: JobSourceItem[] | null;
  company_ids?: CompanyIdsItem | null;
  company_name?: string | null;
  company_url?: string | null;
  company_domain?: string | null;
  company_logo_url?: string | null;
  company_description?: string | null;
  company_size_range?: string | null;
  company_employees_count?: number | null;
  company_followers?: number | null;
  company_industry?: string | null;
  company_enriched_keywords?: string[] | null;
  company_hq_region?: string[] | null;
  company_hq_country?: string | null;
  company_hq_country_iso2?: string | null;
  company_hq_country_iso3?: string | null;
  company_hq_location?: string | null;
  company_hq_full_address?: string | null;
  company_hq_city?: string | null;
  company_hq_state?: string | null;
  company_hq_street?: string | null;
  company_hq_zipcode?: string | null;
  company_locations_full?: CompanyLocationItem[] | null;
  company_last_funding_round_type?: string | null;
  company_last_funding_round_announced_date?: string | null;
  company_last_funding_round_lead_investors?: string[] | null;
  company_last_funding_round_amount_raised?: number | null;
  company_last_funding_round_amount_raised_currency?: string | null;
  company_last_funding_round_num_investors?: number | null;
  company_technologies?: CompanyTechnologyItem[] | null;
  company_type?: string | null;
  salary?: SalaryItem[] | null;
  benefits?: string[] | null;
  is_urgently_hiring?: boolean | null;
  is_easy_apply?: boolean | null;
  is_responsive_employer?: boolean | null;
  shift_schedule?: string[] | null;
  accepts_remote?: boolean | null;
}

export interface RecruiterItem {
  profile_url?: string | null;
  full_name?: string | null;
  first_name?: string | null;
  middle_name?: string | null;
  last_name?: string | null;
}

export interface SalaryItem {
  min_value?: number | null;
  max_value?: number | null;
  currency?: string | null;
  type?: string | null;
  text?: string | null;
  source?: string | null;
}
