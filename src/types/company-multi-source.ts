// Generated from the public Coresignal API specification. Do not edit.

export interface AcquiredBySummary {
  acquirer_name?: string | null;
  announced_date?: string | null;
  price?: number | null;
  currency?: string | null;
}

export interface AcquisitionListSource1Item {
  acquiree_name?: string | null;
  announced_date?: string | null;
  price?: string | null;
  currency?: string | null;
}

export interface AcquisitionListSource2Item {
  acquiree_name?: string | null;
  announced_date?: string | null;
  price?: number | null;
  currency?: string | null;
}

export interface AcquisitionListSource5Item {
  acquiree_name?: string | null;
  announced_date?: string | null;
  price?: string | null;
  currency?: string | null;
}

export interface ActiveJobPostingsCountByMonthItem {
  active_job_postings_count?: number | null;
  date?: string | null;
}

export interface ActiveJobPostingsCountChange {
  current?: number | null;
  change_monthly?: number | null;
  change_monthly_percentage?: number | null;
  change_quarterly?: number | null;
  change_quarterly_percentage?: number | null;
  change_yearly?: number | null;
  change_yearly_percentage?: number | null;
}

export interface ActiveJobPostingsItem {
  job_posting_id?: number | null;
  job_posting_title?: string | null;
}

export interface AdditionalPayItem {
  title?: string | null;
  additional_pay_values?: AdditionalPayValuesItem[] | null;
  currency?: string | null;
  pay_period?: string | null;
  salary_updated_at?: string | null;
}

export interface AdditionalPayValuesItem {
  additional_pay_p25?: number | null;
  additional_pay_median?: number | null;
  additional_pay_p75?: number | null;
  additional_pay_type?: string | null;
}

export interface AffiliatedPagesItem {
  id?: string | null;
  affiliated_company_id?: number | null;
  url?: string | null;
  name?: string | null;
  location?: string | null;
  industry?: string | null;
}

export interface AvgTenureByDepartmentMonths {
  medical?: number | null;
  sales?: number | null;
  hr?: number | null;
  legal?: number | null;
  marketing?: number | null;
  finance?: number | null;
  technical?: number | null;
  consulting?: number | null;
  operations?: number | null;
  product?: number | null;
  general_management?: number | null;
  administrative?: number | null;
  customer_service?: number | null;
  project_management?: number | null;
  design?: number | null;
  research?: number | null;
  trades?: number | null;
  real_estate?: number | null;
  education?: number | null;
  other_department?: number | null;
}

export interface AvgTenureBySeniorityMonths {
  owner?: number | null;
  founder?: number | null;
  clevel?: number | null;
  partner?: number | null;
  vp?: number | null;
  head?: number | null;
  director?: number | null;
  manager?: number | null;
  senior?: number | null;
  intern?: number | null;
  specialist?: number | null;
  other_management?: number | null;
}

export interface BaseSalaryItem {
  title?: string | null;
  salary_p25?: number | null;
  salary_median?: number | null;
  salary_p75?: number | null;
  currency?: string | null;
  pay_period?: string | null;
  salary_updated_at?: string | null;
}

export interface CompanyLocationsFullItem {
  location_address?: string | null;
  is_primary?: number | null;
  city?: string | null;
  state?: string | null;
  street?: string | null;
  zip_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  country?: string | null;
  country_iso_2?: string | null;
  country_iso_3?: string | null;
  regions?: CompanyLocationsFullRegionsItem[] | null;
}

export interface CompanyLocationsFullRegionsItem {
  region?: string | null;
}

export interface CompanyUpdatesItem {
  followers?: number | null;
  date?: string | null;
  description?: string | null;
  reactions_count?: number | null;
  comments_count?: number | null;
  reshared_post_author?: string | null;
  reshared_post_author_url?: string | null;
  reshared_post_author_headline?: string | null;
  reshared_post_description?: string | null;
  reshared_post_followers?: number | null;
  reshared_post_date?: string | null;
}

export interface CompetitorsItem {
  company_name?: string | null;
  similarity_score?: number | null;
}

export interface CompetitorsWebsitesItem {
  website?: string | null;
  similarity_score?: number | null;
  total_website_visits_monthly?: number | null;
  category?: string | null;
  rank_category?: number | null;
}

export interface DeparturesCountByMonthItem {
  departures_count?: number | null;
  date?: string | null;
}

export interface EmployeeAttritionRateByMonthItem {
  employee_attrition_rate?: number | null;
  date?: string | null;
}

export interface EmployeeReviewsScoreAggregatedByMonthItem {
  aggregated_score?: number | null;
  date?: string | null;
}

export interface EmployeeReviewsScoreAggregatedChange {
  current?: number | null;
  change_monthly?: number | null;
  change_quarterly?: number | null;
  change_yearly?: number | null;
}

export interface EmployeeReviewsScoreBreakdown {
  business_outlook?: number | null;
  career_opportunities?: number | null;
  ceo_approval?: number | null;
  compensation_benefits?: number | null;
  culture_values?: number | null;
  diversity_inclusion?: number | null;
  recommend?: number | null;
  senior_management?: number | null;
  work_life_balance?: number | null;
}

export interface EmployeeReviewsScoreBusinessOutlookByMonthItem {
  business_outlook_score?: number | null;
  date?: string | null;
}

export interface EmployeeReviewsScoreBusinessOutlookChange {
  current?: number | null;
  change_monthly?: number | null;
  change_quarterly?: number | null;
  change_yearly?: number | null;
}

export interface EmployeeReviewsScoreCareerOpportunitiesByMonthItem {
  career_opportunities_score?: number | null;
  date?: string | null;
}

export interface EmployeeReviewsScoreCareerOpportunitiesChange {
  current?: number | null;
  change_monthly?: number | null;
  change_quarterly?: number | null;
  change_yearly?: number | null;
}

export interface EmployeeReviewsScoreCeoApprovalByMonthItem {
  ceo_approval_score?: number | null;
  date?: string | null;
}

export interface EmployeeReviewsScoreCeoApprovalChange {
  current?: number | null;
  change_monthly?: number | null;
  change_quarterly?: number | null;
  change_yearly?: number | null;
}

export interface EmployeeReviewsScoreCompensationBenefitsByMonthItem {
  compensation_benefits_score?: number | null;
  date?: string | null;
}

export interface EmployeeReviewsScoreCompensationBenefitsChange {
  current?: number | null;
  change_monthly?: number | null;
  change_quarterly?: number | null;
  change_yearly?: number | null;
}

export interface EmployeeReviewsScoreCultureValuesByMonthItem {
  culture_values_score?: number | null;
  date?: string | null;
}

export interface EmployeeReviewsScoreCultureValuesChange {
  current?: number | null;
  change_monthly?: number | null;
  change_quarterly?: number | null;
  change_yearly?: number | null;
}

export interface EmployeeReviewsScoreDistribution {
  score_1?: number | null;
  score_2?: number | null;
  score_3?: number | null;
  score_4?: number | null;
  score_5?: number | null;
}

export interface EmployeeReviewsScoreDiversityInclusionByMonthItem {
  diversity_inclusion_score?: number | null;
  date?: string | null;
}

export interface EmployeeReviewsScoreDiversityInclusionChange {
  current?: number | null;
  change_monthly?: number | null;
  change_quarterly?: number | null;
  change_yearly?: number | null;
}

export interface EmployeeReviewsScoreRecommendByMonthItem {
  recommend_score?: number | null;
  date?: string | null;
}

export interface EmployeeReviewsScoreRecommendChange {
  current?: number | null;
  change_monthly?: number | null;
  change_quarterly?: number | null;
  change_yearly?: number | null;
}

export interface EmployeeReviewsScoreSeniorManagementByMonthItem {
  senior_management_score?: number | null;
  date?: string | null;
}

export interface EmployeeReviewsScoreSeniorManagementChange {
  current?: number | null;
  change_monthly?: number | null;
  change_quarterly?: number | null;
  change_yearly?: number | null;
}

export interface EmployeeReviewsScoreWorkLifeBalanceByMonthItem {
  work_life_balance_score?: number | null;
  date?: string | null;
}

export interface EmployeeReviewsScoreWorkLifeBalanceChange {
  current?: number | null;
  change_monthly?: number | null;
  change_quarterly?: number | null;
  change_yearly?: number | null;
}

export interface EmployeesCountBreakdownByDepartment {
  employees_count_medical?: number | null;
  employees_count_sales?: number | null;
  employees_count_hr?: number | null;
  employees_count_legal?: number | null;
  employees_count_marketing?: number | null;
  employees_count_finance?: number | null;
  employees_count_technical?: number | null;
  employees_count_consulting?: number | null;
  employees_count_operations?: number | null;
  employees_count_product?: number | null;
  employees_count_general_management?: number | null;
  employees_count_administrative?: number | null;
  employees_count_customer_service?: number | null;
  employees_count_project_management?: number | null;
  employees_count_design?: number | null;
  employees_count_research?: number | null;
  employees_count_trades?: number | null;
  employees_count_real_estate?: number | null;
  employees_count_education?: number | null;
  employees_count_other_department?: number | null;
}

export interface EmployeesCountBreakdownByDepartmentByMonthItem {
  employees_count_breakdown_by_department?: EmployeesCountBreakdownByDepartment | null;
  date?: string | null;
}

export interface EmployeesCountBreakdownByRegion {
  employees_count_eastern_europe?: number | null;
  employees_count_latin_america?: number | null;
  employees_count_southern_europe?: number | null;
  employees_count_sub_saharan_africa?: number | null;
  employees_count_central_asia?: number | null;
  employees_count_northern_america?: number | null;
  employees_count_australia_new_zealand?: number | null;
  employees_count_northern_europe?: number | null;
  employees_count_south_eastern_asia?: number | null;
  employees_count_polynesia?: number | null;
  employees_count_southern_asia?: number | null;
  employees_count_northern_africa?: number | null;
  employees_count_melanesia?: number | null;
  employees_count_western_europe?: number | null;
  employees_count_western_asia?: number | null;
  employees_count_eastern_asia?: number | null;
  employees_count_micronesia?: number | null;
  employees_count_unknown?: number | null;
}

export interface EmployeesCountBreakdownByRegionByMonthItem {
  employees_count_breakdown_by_region?: EmployeesCountBreakdownByRegion | null;
  date?: string | null;
}

export interface EmployeesCountBreakdownBySeniority {
  employees_count_owner?: number | null;
  employees_count_founder?: number | null;
  employees_count_clevel?: number | null;
  employees_count_partner?: number | null;
  employees_count_vp?: number | null;
  employees_count_head?: number | null;
  employees_count_director?: number | null;
  employees_count_manager?: number | null;
  employees_count_senior?: number | null;
  employees_count_intern?: number | null;
  employees_count_specialist?: number | null;
  employees_count_other_management?: number | null;
}

export interface EmployeesCountBreakdownBySeniorityByMonthItem {
  employees_count_breakdown_by_seniority?: EmployeesCountBreakdownBySeniority | null;
  date?: string | null;
}

export interface EmployeesCountByCountry {
  country?: string | null;
  employee_count?: number | null;
}

export interface EmployeesCountByCountryByMonthItem {
  employees_count_by_country?: EmployeesCountByCountry[] | null;
  date?: string | null;
}

export interface EmployeesCountByMonthItem {
  employees_count?: number | null;
  date?: string | null;
}

export interface EmployeesCountChange {
  current?: number | null;
  change_monthly?: number | null;
  change_monthly_percentage?: number | null;
  change_quarterly?: number | null;
  change_quarterly_percentage?: number | null;
  change_yearly?: number | null;
  change_yearly_percentage?: number | null;
}

export interface EmployeesCountInferredByMonthItem {
  employees_count_inferred?: number | null;
  date?: string | null;
}

export interface FeaturedEmployeesItem {
  id?: string | null;
  full_name?: string | null;
  headline?: string | null;
  profile_url?: string | null;
}

export interface FundingRoundsItem {
  type?: string | null;
  announced_date?: string | null;
  investors?: InvestorsItem[] | null;
  amount_raised?: number | null;
  amount_raised_currency?: string | null;
  num_investors?: number | null;
  num_partners?: number | null;
}

export interface IncomeStatementsItem {
  cost_of_goods_sold?: number | null;
  cost_of_goods_sold_currency?: string | null;
  ebit?: number | null;
  ebitda?: number | null;
  ebitda_margin?: number | null;
  ebit_margin?: number | null;
  earnings_per_share?: number | null;
  gross_profit?: number | null;
  gross_profit_margin?: number | null;
  income_tax_expense?: number | null;
  interest_expense?: number | null;
  interest_income?: number | null;
  net_income?: number | null;
  period_display_end_date?: string | null;
  period_end_date?: string | null;
  period_type?: string | null;
  pre_tax_profit?: number | null;
  revenue?: number | null;
  total_operating_expense?: number | null;
}

export interface InvestorsItem {
  name?: string | null;
  entity_id?: number | null;
  entity?: string | null;
  is_lead?: boolean | null;
  partner_identifiers?: PartnerIdentifiersItem[] | null;
}

export interface KeyEmployeeChangeEventsItem {
  employee_change_event_name?: string | null;
  employee_change_event_date?: string | null;
  employee_change_event_url?: string | null;
}

export interface KeyExecutiveArrivalsItem {
  parent_id?: number | null;
  member_full_name?: string | null;
  member_position_title?: string | null;
  arrival_date?: string | null;
}

export interface KeyExecutiveDeparturesItem {
  parent_id?: number | null;
  member_full_name?: string | null;
  member_position_title?: string | null;
  departure_date?: string | null;
}

export interface KeyExecutivesItem {
  parent_id?: number | null;
  member_full_name?: string | null;
  member_position_title?: string | null;
}

export interface LastFundingRound {
  type?: string | null;
  announced_date?: string | null;
  investors?: InvestorsItem[] | null;
  amount_raised?: number | null;
  amount_raised_currency?: string | null;
  num_investors?: number | null;
  num_partners?: number | null;
}

export interface MultiSourceCompanyFilters {
  /** Company name. Searches the name, its aliases and the legal name. */
  name?: string | string[] | null;
  /** Company name, matched whole and case sensitive. */
  exact_name?: string | string[] | null;
  /** Company website. Searches the URL, its domain and known aliases. */
  website?: string | string[] | null;
  /** Company website, matched whole. */
  exact_website?: string | string[] | null;
  /** Professional network URL or shorthand name. */
  professional_network_url?: string | string[] | null;
  /** Headquarters country name. E.g.: 'United States'. Matches words within the name, so 'States' also matches United States; the `exact_` variant matches the whole name. */
  hq_country?: string | string[] | null;
  /** Headquarters country name, matched whole and case insensitive. E.g.: 'United States'. */
  exact_hq_country?: string | string[] | null;
  /** Two-letter ISO 3166-1 alpha-2 country code of the headquarters. E.g.: 'US', ['US', 'GB']. */
  hq_country_iso2?: string | string[] | null;
  /** Headquarters city. */
  hq_city?: string | string[] | null;
  /** Headquarters state or region. */
  hq_state?: string | string[] | null;
  /** Headquarters location as a single string. */
  hq_location?: string | string[] | null;
  /** Industry. E.g.: 'Software', 'Software | Internet'. */
  industry?: string | string[] | null;
  /** Industry, matched whole and case sensitive. */
  exact_industry?: string | string[] | null;
  /** Employee size range as stored on the record. E.g.: '51-200'. */
  size_range?: string | string[] | null;
  /** Minimum employee count. */
  employees_count_gte?: number | null;
  /** Maximum employee count. */
  employees_count_lte?: number | null;
  /** Earliest founding year. Four digits. */
  founded_year_gte?: number | null;
  /** Latest founding year. Four digits. */
  founded_year_lte?: number | null;
  /** Company type. E.g.: 'Privately Held'. */
  type?: string | string[] | null;
  /** Whether the company sells to businesses. */
  is_b2b?: boolean | null;
  /** Whether the company is publicly traded. */
  is_public?: boolean | null;
  /** Whether the company sells software as a service. */
  is_saas?: boolean | null;
  /** Business model. */
  business_model?: string | string[] | null;
  /** Company description. Searches the description and its enriched variant. */
  description?: string | string[] | null;
  /** Categories and keywords. */
  categories_and_keywords?: string | string[] | null;
  /** Business areas. */
  business_areas?: string | string[] | null;
  /** Offerings. */
  offerings?: string | string[] | null;
  /** Technology used by the company. E.g.: 'Salesforce'. Matched as text, so a value contained in a longer technology name also matches. */
  technologies_used?: string | string[] | null;
  /** Minimum number of active job postings. */
  active_job_postings_count_gte?: number | null;
  /** Maximum number of active job postings. */
  active_job_postings_count_lte?: number | null;
  /** Title of an active job posting. */
  active_job_postings_title?: string | string[] | null;
  /** Minimum annual revenue. Matches if either revenue source is in range. */
  revenue_gte?: number | null;
  /** Maximum annual revenue. Matches if either revenue source is in range. */
  revenue_lte?: number | null;
  /** Type of the last funding round. E.g.: 'Series A'. Matched as text, so a value contained in a longer type also matches: 'Seed' returns Pre-Seed rounds too. */
  last_funding_round_type?: string | string[] | null;
  /** Earliest announcement date of the last funding round. */
  last_funding_round_date_gte?: string | null;
  /** Latest announcement date of the last funding round. */
  last_funding_round_date_lte?: string | null;
  /** Earliest record creation date. */
  created_at_gte?: string | null;
  /** Latest record creation date. */
  created_at_lte?: string | null;
  /** Earliest record update date. */
  last_updated_at_gte?: string | null;
  /** Latest record update date. */
  last_updated_at_lte?: string | null;
  /** External source identifier. Matched as text, so a value contained in a longer id also matches. */
  source_id?: string | string[] | null;
  /** 1 returns only deleted companies, 0 only companies that are not deleted. Leave it out to get both. */
  is_deleted?: number | null;
  /** Company name. Searches the name, its aliases and the legal name. */
  exclude_name?: string | string[] | null;
  /** Company name, matched whole and case sensitive. */
  exclude_exact_name?: string | string[] | null;
  /** Company website. Searches the URL, its domain and known aliases. */
  exclude_website?: string | string[] | null;
  /** Headquarters country name. E.g.: 'United States'. Matches words within the name, so 'States' also matches United States; the `exact_` variant matches the whole name. */
  exclude_hq_country?: string | string[] | null;
  /** Headquarters country name, matched whole and case insensitive. E.g.: 'United States'. */
  exclude_exact_hq_country?: string | string[] | null;
  /** Two-letter ISO 3166-1 alpha-2 country code of the headquarters. E.g.: 'US', ['US', 'GB']. */
  exclude_hq_country_iso2?: string | string[] | null;
  /** Industry. E.g.: 'Software', 'Software | Internet'. */
  exclude_industry?: string | string[] | null;
  /** Industry, matched whole and case sensitive. */
  exclude_exact_industry?: string | string[] | null;
  /** Company type. E.g.: 'Privately Held'. */
  exclude_type?: string | string[] | null;
  /** Company description. Searches the description and its enriched variant. */
  exclude_description?: string | string[] | null;
  /** Categories and keywords. */
  exclude_categories_and_keywords?: string | string[] | null;
  /** Business areas. */
  exclude_business_areas?: string | string[] | null;
  /** Offerings. */
  exclude_offerings?: string | string[] | null;
  /** Technology used by the company. E.g.: 'Salesforce'. Matched as text, so a value contained in a longer technology name also matches. */
  exclude_technologies_used?: string | string[] | null;
}

export interface MultiSourceCompanyPreview {
  id?: number;
  company_name?: string | null;
  website?: string | null;
  unique_domain?: boolean | null;
  size_range?: string | null;
  employees_count?: number | null;
  industry?: string | null;
  hq_country?: string | null;
  company_logo?: string | null;
  _score?: number;
}

export interface MultiSourceCompanyResponseModel {
  id?: number | null;
  source_id?: string | null;
  company_name?: string | null;
  company_name_alias?: string[] | null;
  company_legal_name?: string | null;
  created_at?: string | null;
  last_updated_at?: string | null;
  website?: string | null;
  website_domain?: string | null;
  website_alias?: string[] | null;
  unique_website?: boolean | null;
  unique_domain?: boolean | null;
  expired_domain?: boolean | null;
  is_deleted?: number | null;
  quality?: number | null;
  processed_at?: string | null;
  facebook_url?: string[] | null;
  twitter_url?: string[] | null;
  crunchbase_url?: string | null;
  instagram_url?: string[] | null;
  youtube_url?: string[] | null;
  github_url?: string[] | null;
  reddit_url?: string[] | null;
  discord_url?: string[] | null;
  pinterest_url?: string[] | null;
  tiktok_url?: string[] | null;
  company_logo?: string | null;
  company_logo_url?: string | null;
  stock_ticker?: StockTickerItem[] | null;
  is_b2b?: number | null;
  business_areas?: string[] | null;
  offerings?: string[] | null;
  is_saas?: boolean | null;
  business_model?: string[] | null;
  is_public?: boolean | null;
  description?: string | null;
  description_enriched?: string | null;
  description_metadata_raw?: string | null;
  tagline?: string | null;
  sic_codes?: string[] | null;
  naics_codes?: string[] | null;
  industry?: string | null;
  categories_and_keywords?: string[] | null;
  type?: string | null;
  status?: Status | null;
  founded_year?: string | null;
  size_range?: string | null;
  employees_count?: number | null;
  followers_count_twitter?: number | null;
  followers_count_owler?: number | null;
  hq_region?: string[] | null;
  hq_country?: string | null;
  hq_country_iso2?: string | null;
  hq_country_iso3?: string | null;
  hq_location?: string | null;
  hq_full_address?: string | null;
  hq_city?: string | null;
  hq_state?: string | null;
  hq_street?: string | null;
  hq_zipcode?: string | null;
  hq_latitude?: number | null;
  hq_longitude?: number | null;
  hq_apartment?: string | null;
  hq_suite?: string | null;
  company_locations_full?: CompanyLocationsFullItem[] | null;
  company_updates?: CompanyUpdatesItem[] | null;
  num_technologies_used?: number | null;
  technologies_used?: TechnologyItem[] | null;
  ipo_date?: string | null;
  ipo_share_price?: number | null;
  ipo_share_price_currency?: string | null;
  stock_information?: StockInformationItem[] | null;
  revenue_annual_range?: RevenueAnnualRange | null;
  revenue_annual?: RevenueAnnual | null;
  revenue_quarterly?: RevenueQuarterly | null;
  income_statements?: IncomeStatementsItem[] | null;
  last_funding_round?: LastFundingRound | null;
  funding_rounds?: FundingRoundsItem[] | null;
  ownership_status?: string | null;
  parent_company_information?: ParentCompanyInformation | null;
  acquired_by_summary?: AcquiredBySummary | null;
  num_acquisitions_source_1?: number | null;
  acquisition_list_source_1?: AcquisitionListSource1Item[] | null;
  num_acquisitions_source_2?: number | null;
  acquisition_list_source_2?: AcquisitionListSource2Item[] | null;
  num_acquisitions_source_5?: number | null;
  acquisition_list_source_5?: AcquisitionListSource5Item[] | null;
  competitors?: CompetitorsItem[] | null;
  competitors_websites?: CompetitorsWebsitesItem[] | null;
  affiliated_pages?: AffiliatedPagesItem[] | null;
  similar_pages?: SimilarPagesItem[] | null;
  company_phone_numbers?: string[] | null;
  company_emails?: string[] | null;
  pricing_available?: boolean | null;
  free_trial_available?: boolean | null;
  demo_available?: boolean | null;
  is_downloadable?: boolean | null;
  mobile_apps_exist?: boolean | null;
  online_reviews_exist?: boolean | null;
  documentation_exist?: boolean | null;
  product_reviews_count?: number | null;
  product_reviews_aggregate_score?: number | null;
  product_reviews_score_distribution?: ProductReviewsScoreDistribution | null;
  product_pricing_summary?: ProductPricingSummaryItem[] | null;
  num_news_articles?: number | null;
  news_articles?: NewsArticlesItem[] | null;
  total_website_visits_monthly?: number | null;
  visits_change_monthly?: number | null;
  rank_global?: number | null;
  rank_country?: number | null;
  rank_category?: number | null;
  visits_breakdown_by_country?: VisitsBreakdownByCountryItem[] | null;
  visits_breakdown_by_gender?: VisitsBreakdownByGender | null;
  visits_breakdown_by_age?: VisitsBreakdownByAge | null;
  bounce_rate?: number | null;
  pages_per_visit?: number | null;
  average_visit_duration_seconds?: number | null;
  similarly_ranked_websites?: string[] | null;
  top_topics?: string[] | null;
  company_employee_reviews_count?: number | null;
  company_employee_reviews_aggregate_score?: number | null;
  employee_reviews_score_breakdown?: EmployeeReviewsScoreBreakdown | null;
  employee_reviews_score_distribution?: EmployeeReviewsScoreDistribution | null;
  active_job_postings_count?: number | null;
  active_job_postings?: ActiveJobPostingsItem[] | null;
  active_job_postings_count_change?: ActiveJobPostingsCountChange | null;
  active_job_postings_count_by_month?: ActiveJobPostingsCountByMonthItem[] | null;
  base_salary?: BaseSalaryItem[] | null;
  additional_pay?: AdditionalPayItem[] | null;
  total_salary?: TotalSalaryItem[] | null;
  employees_count_inferred?: number | null;
  employees_count_inferred_by_month?: EmployeesCountInferredByMonthItem[] | null;
  departures_count?: number | null;
  departures_count_by_month?: DeparturesCountByMonthItem[] | null;
  employee_attrition_rate?: number | null;
  employee_attrition_rate_by_month?: EmployeeAttritionRateByMonthItem[] | null;
  top_previous_companies?: TopPreviousCompaniesItem[] | null;
  top_next_companies?: TopNextCompaniesItem[] | null;
  key_executives?: KeyExecutivesItem[] | null;
  featured_employees?: FeaturedEmployeesItem[] | null;
  key_employee_change_events?: KeyEmployeeChangeEventsItem[] | null;
  key_executive_arrivals?: KeyExecutiveArrivalsItem[] | null;
  key_executive_departures?: KeyExecutiveDeparturesItem[] | null;
  employees_count_change?: EmployeesCountChange | null;
  employees_count_by_month?: EmployeesCountByMonthItem[] | null;
  employees_count_breakdown_by_seniority?: EmployeesCountBreakdownBySeniority | null;
  employees_count_breakdown_by_seniority_by_month?: EmployeesCountBreakdownBySeniorityByMonthItem[] | null;
  employees_count_breakdown_by_department?: EmployeesCountBreakdownByDepartment | null;
  employees_count_breakdown_by_department_by_month?: EmployeesCountBreakdownByDepartmentByMonthItem[] | null;
  avg_tenure_by_seniority_months?: AvgTenureBySeniorityMonths | null;
  avg_tenure_by_department_months?: AvgTenureByDepartmentMonths | null;
  employees_count_breakdown_by_region?: EmployeesCountBreakdownByRegion | null;
  employees_count_breakdown_by_region_by_month?: EmployeesCountBreakdownByRegionByMonthItem[] | null;
  employees_count_by_country?: EmployeesCountByCountry[] | null;
  employees_count_by_country_by_month?: EmployeesCountByCountryByMonthItem[] | null;
  product_reviews_score_change?: ProductReviewsScoreChange | null;
  product_reviews_score_by_month?: ProductReviewsScoreByMonthItem[] | null;
  total_website_visits_change?: TotalWebsiteVisitsChange | null;
  total_website_visits_by_month?: TotalWebsiteVisitsByMonthItem[] | null;
  employee_reviews_score_aggregated_change?: EmployeeReviewsScoreAggregatedChange | null;
  employee_reviews_score_aggregated_by_month?: EmployeeReviewsScoreAggregatedByMonthItem[] | null;
  employee_reviews_score_business_outlook_change?: EmployeeReviewsScoreBusinessOutlookChange | null;
  employee_reviews_score_business_outlook_by_month?: EmployeeReviewsScoreBusinessOutlookByMonthItem[] | null;
  employee_reviews_score_career_opportunities_change?: EmployeeReviewsScoreCareerOpportunitiesChange | null;
  employee_reviews_score_career_opportunities_by_month?: EmployeeReviewsScoreCareerOpportunitiesByMonthItem[] | null;
  employee_reviews_score_ceo_approval_change?: EmployeeReviewsScoreCeoApprovalChange | null;
  employee_reviews_score_ceo_approval_by_month?: EmployeeReviewsScoreCeoApprovalByMonthItem[] | null;
  employee_reviews_score_compensation_benefits_change?: EmployeeReviewsScoreCompensationBenefitsChange | null;
  employee_reviews_score_compensation_benefits_by_month?: EmployeeReviewsScoreCompensationBenefitsByMonthItem[] | null;
  employee_reviews_score_culture_values_change?: EmployeeReviewsScoreCultureValuesChange | null;
  employee_reviews_score_culture_values_by_month?: EmployeeReviewsScoreCultureValuesByMonthItem[] | null;
  employee_reviews_score_diversity_inclusion_change?: EmployeeReviewsScoreDiversityInclusionChange | null;
  employee_reviews_score_diversity_inclusion_by_month?: EmployeeReviewsScoreDiversityInclusionByMonthItem[] | null;
  employee_reviews_score_recommend_change?: EmployeeReviewsScoreRecommendChange | null;
  employee_reviews_score_recommend_by_month?: EmployeeReviewsScoreRecommendByMonthItem[] | null;
  employee_reviews_score_senior_management_change?: EmployeeReviewsScoreSeniorManagementChange | null;
  employee_reviews_score_senior_management_by_month?: EmployeeReviewsScoreSeniorManagementByMonthItem[] | null;
  employee_reviews_score_work_life_balance_change?: EmployeeReviewsScoreWorkLifeBalanceChange | null;
  employee_reviews_score_work_life_balance_by_month?: EmployeeReviewsScoreWorkLifeBalanceByMonthItem[] | null;
}

export interface NewsArticlesItem {
  headline?: string | null;
  published_date?: string | null;
  summary?: string | null;
  article_url?: string | null;
  source?: string | null;
}

export interface ParentCompanyInformation {
  parent_company_id?: number | null;
  parent_company_name?: string | null;
  parent_company_website?: string | null;
  date?: string | null;
}

export interface PartnerIdentifiersItem {
  name?: string | null;
  entity_id?: number | null;
  entity?: string | null;
}

export interface ProductPricingSummaryItem {
  details?: string | null;
  price?: string | null;
  type?: string | null;
}

export interface ProductReviewsScoreByMonthItem {
  product_reviews_score?: number | null;
  date?: string | null;
}

export interface ProductReviewsScoreChange {
  current?: number | null;
  change_monthly?: number | null;
  change_quarterly?: number | null;
  change_yearly?: number | null;
}

export interface ProductReviewsScoreDistribution {
  score_1?: number | null;
  score_2?: number | null;
  score_3?: number | null;
  score_4?: number | null;
  score_5?: number | null;
}

export interface RevenueAnnual {
  source_5_annual_revenue?: Source5AnnualRevenue | null;
  source_1_annual_revenue?: Source1AnnualRevenue | null;
}

export interface RevenueAnnualRange {
  source_4_annual_revenue_range?: Source4AnnualRevenueRange | null;
  source_6_annual_revenue_range?: Source6AnnualRevenueRange | null;
}

export interface RevenueQuarterly {
  value?: number | null;
  currency?: string | null;
}

export interface SimilarPagesItem {
  id?: string | null;
  name?: string | null;
  industry?: string | null;
  url?: string | null;
  location?: string | null;
}

export interface Source1AnnualRevenue {
  annual_revenue?: number | null;
  annual_revenue_currency?: string | null;
}

export interface Source4AnnualRevenueRange {
  annual_revenue_range_from?: number | null;
  annual_revenue_range_to?: number | null;
  annual_revenue_range_currency?: string | null;
}

export interface Source5AnnualRevenue {
  annual_revenue?: number | null;
  annual_revenue_currency?: string | null;
}

export interface Source6AnnualRevenueRange {
  annual_revenue_range_from?: number | null;
  annual_revenue_range_to?: number | null;
  annual_revenue_range_currency?: string | null;
}

export interface Status {
  value?: string | null;
  comment?: string | null;
}

export interface StockInformationItem {
  closing_price?: number | null;
  currency?: string | null;
  date?: string | null;
  marketcap?: number | null;
}

export interface StockTickerItem {
  exchange?: string | null;
  ticker?: string | null;
}

export interface TechnologyItem {
  technology?: string | null;
  first_verified_at?: string | null;
  last_verified_at?: string | null;
}

export interface TopNextCompaniesItem {
  company_id?: number | null;
  company_name?: string | null;
  count?: number | null;
}

export interface TopPreviousCompaniesItem {
  company_id?: number | null;
  company_name?: string | null;
  count?: number | null;
}

export interface TotalSalaryItem {
  title?: string | null;
  salary_p25?: number | null;
  salary_median?: number | null;
  salary_p75?: number | null;
  currency?: string | null;
  pay_period?: string | null;
  salary_updated_at?: string | null;
}

export interface TotalWebsiteVisitsByMonthItem {
  total_website_visits?: number | null;
  date?: string | null;
}

export interface TotalWebsiteVisitsChange {
  current?: number | null;
  change_monthly?: number | null;
  change_monthly_percentage?: number | null;
  change_quarterly?: number | null;
  change_quarterly_percentage?: number | null;
  change_yearly?: number | null;
  change_yearly_percentage?: number | null;
}

export interface VisitsBreakdownByAge {
  age_18_24_percentage?: number | null;
  age_25_34_percentage?: number | null;
  age_35_44_percentage?: number | null;
  age_45_54_percentage?: number | null;
  age_55_64_percentage?: number | null;
  age_65_plus_percentage?: number | null;
}

export interface VisitsBreakdownByCountryItem {
  country?: string | null;
  percentage?: number | null;
  percentage_monthly_change?: number | null;
}

export interface VisitsBreakdownByGender {
  male_percentage?: number | null;
  female_percentage?: number | null;
}

export type MultiSourceCompanyBundle = "company_intelligence" | "core_company_data" | "financial_information" | "growth_signals" | "workforce_intelligence";
