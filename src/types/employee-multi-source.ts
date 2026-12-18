// Generated from the public Coresignal API specification. Do not edit.

export interface AwardsItem {
  title?: string | null;
  issuer?: string | null;
  description?: string | null;
  date?: string | null;
  date_year?: number | null;
  date_month?: number | null;
  order_in_profile?: number | null;
}

export interface CertificationsItem {
  title?: string | null;
  issuer?: string | null;
  issuer_url?: string | null;
  credential_id?: string | null;
  certificate_url?: string | null;
  certificate_logo_url?: string | null;
  date_from?: string | null;
  date_from_year?: number | null;
  date_from_month?: number | null;
  date_to?: string | null;
  date_to_year?: number | null;
  date_to_month?: number | null;
  order_in_profile?: number | null;
}

export interface CompaniesEngagedWithItem {
  id?: number | null;
  name?: string | null;
  shorthand_name?: string | null;
  company_url?: string | null;
  posts_reacted_count?: number | null;
  posts_commented_count?: number | null;
  posts_reposted_count?: number | null;
  last_signal_date?: string | null;
  last_engaged_post_url?: string | null;
}

export interface CompaniesMentionedItem {
  id?: number | null;
  name?: string | null;
  shorthand_name?: string | null;
  company_url?: string | null;
  mentions_count?: number | null;
}

export interface CompanyStockTickerItem {
  exchange?: string | null;
  ticker?: string | null;
}

export interface CoursesItem {
  organizer?: string | null;
  title?: string | null;
  order_in_profile?: number | null;
}

export interface EventsItem {
  name?: string | null;
  role?: string | null;
  date?: string | null;
  location?: string | null;
}

export interface ExitsItem {
  company_name?: string | null;
  company_description?: string | null;
}

export interface ExperienceRecentlyStartedItem {
  company_id?: number | null;
  company_name?: string | null;
  company_url?: string | null;
  company_shorthand_name?: string | null;
  date_from?: string | null;
  date_to?: string | null;
  title?: string | null;
  identification_date?: string | null;
}

export interface GitHubReposSummaryItem {
  name?: string | null;
  summary?: string | null;
  stars?: number | null;
  contributions_count?: number | null;
}

export interface InternalPromotionRate {
  promotion_count?: number | null;
  avg_months_per_promotion?: number | null;
  recently_promoted?: boolean | null;
}

export interface LanguageSItem {
  language?: string | null;
  proficiency?: string | null;
  order_in_profile?: number | null;
}

export interface MultiSourceEmployeeFilters {
  /** Full name. */
  full_name?: string | string[] | null;
  /** Profile headline. */
  headline?: string | string[] | null;
  /** Profile summary. */
  summary?: string | string[] | null;
  /** Searches the summary and the description and position title of every experience; a match in any of them counts. */
  keyword?: string | string[] | null;
  /** Skills inferred from the profile. E.g.: 'Python'. */
  inferred_skills?: string | string[] | null;
  /** Professional network profile URL or shorthand name. */
  professional_network_url?: string | string[] | null;
  /** Whether the employee has a current experience. */
  is_working?: boolean | null;
  /** Whether the employee holds a decision-making position. */
  is_decision_maker?: boolean | null;
  /** Minimum total work experience in months. */
  total_experience_duration_months_gte?: number | null;
  /** Maximum total work experience in months. */
  total_experience_duration_months_lte?: number | null;
  /** Minimum median of the projected total salary, compared in the currency and period stored on the record. */
  projected_total_salary_median_gte?: number | null;
  /** Maximum median of the projected total salary, compared in the currency and period stored on the record. */
  projected_total_salary_median_lte?: number | null;
  /** Location as a single string. E.g.: 'Berlin, Germany'. */
  location_full?: string | string[] | null;
  /** Country name, matched whole and case insensitive. E.g.: 'United States'. A code such as 'US' does not match it; use `location_country_iso2` for codes. */
  location_country?: string | string[] | null;
  /** Two-letter ISO 3166-1 alpha-2 country code. E.g.: 'US', ['US', 'GB']. */
  location_country_iso2?: string | string[] | null;
  /** City. */
  location_city?: string | string[] | null;
  /** Position title of a current experience. */
  active_experience_title?: string | string[] | null;
  /** Management level of the current position. E.g.: 'Senior', 'Director'. */
  active_experience_management_level?: string | string[] | null;
  /** Department of the current position. E.g.: 'Engineering and Technical'. */
  active_experience_department?: string | string[] | null;
  /** Company ID of the current employer. */
  active_experience_company_id?: number | number[] | null;
  /** Name of a current employer. */
  active_experience_company_name?: string | string[] | null;
  /** Industry of a current employer. */
  active_experience_company_industry?: string | string[] | null;
  /** Whether a current employer sells software as a service. */
  active_experience_company_is_saas?: boolean | null;
  /** Business model of a current employer. */
  active_experience_company_business_model?: string | string[] | null;
  /** Business areas of a current employer. */
  active_experience_company_business_areas?: string | string[] | null;
  /** true narrows the `experience_` parameters, the null ones included, to a current experience, false to a past one. */
  active_experience?: boolean | null;
  /** Position title of an experience. */
  experience_position_title?: string | string[] | null;
  /** Company name of an experience. */
  experience_company_name?: string | string[] | null;
  /** Company name of an experience, matched whole and case sensitive. */
  exact_experience_company_name?: string | string[] | null;
  /** Company website of an experience, matched on its domain. E.g.: 'coresignal.com'. */
  experience_company_website?: string | string[] | null;
  /** Company website of an experience, matched whole. */
  exact_experience_company_website?: string | string[] | null;
  /** Company professional network URL of an experience. Takes the full URL; a shorthand name does not match. */
  experience_company_professional_network_url?: string | string[] | null;
  /** Company industry of an experience. */
  experience_company_industry?: string | string[] | null;
  /** Company size range of an experience as stored on the record. E.g.: '1000-5000'. */
  experience_company_size_range?: string | string[] | null;
  /** Company ID of an experience. */
  experience_company_id?: number | number[] | null;
  /** Minimum employee count of the company of an experience. */
  experience_company_employees_count_gte?: number | null;
  /** Maximum employee count of the company of an experience. */
  experience_company_employees_count_lte?: number | null;
  /** Earliest start of an experience, as 'YYYY' or 'Month YYYY'. E.g.: '2020', 'January 2020'. */
  experience_date_from_gte?: string | null;
  /** Latest end of an experience, as 'YYYY' or 'Month YYYY'. A current experience has no end, so it does not match. */
  experience_date_to_lte?: string | null;
  /** Description of an experience. */
  experience_description?: string | string[] | null;
  /** Institution name of an education. */
  education_institution_name?: string | string[] | null;
  /** Institution name of an education, matched whole and case sensitive. */
  exact_education_institution_name?: string | string[] | null;
  /** Institution profile URL of an education. */
  education_institution_url?: string | string[] | null;
  /** Degree of an education. E.g.: 'Bachelor of Science'. */
  education_degree?: string | string[] | null;
  /** Description of an education. */
  education_description?: string | string[] | null;
  /** Earliest start year of an education. Four digits. */
  education_date_from_year_gte?: number | null;
  /** Latest end year of an education. Four digits. */
  education_date_to_year_lte?: number | null;
  /** Title of a certification. */
  certifications_title?: string | string[] | null;
  /** Earliest record creation date. */
  created_at_gte?: string | null;
  /** Latest record creation date. */
  created_at_lte?: string | null;
  /** Earliest record update date. */
  updated_at_gte?: string | null;
  /** Latest record update date. */
  updated_at_lte?: string | null;
  /** 1 returns only deleted profiles, 0 only profiles that are not deleted. Leave it out to get both. */
  is_deleted?: number | null;
  /** Profile headline. */
  exclude_headline?: string | string[] | null;
  /** Skills inferred from the profile. E.g.: 'Python'. */
  exclude_inferred_skills?: string | string[] | null;
  /** Two-letter ISO 3166-1 alpha-2 country code. E.g.: 'US', ['US', 'GB']. */
  exclude_location_country_iso2?: string | string[] | null;
  /** City. */
  exclude_location_city?: string | string[] | null;
  /** Position title of a current experience. */
  exclude_active_experience_title?: string | string[] | null;
  /** Management level of the current position. E.g.: 'Senior', 'Director'. */
  exclude_active_experience_management_level?: string | string[] | null;
  /** Department of the current position. E.g.: 'Engineering and Technical'. */
  exclude_active_experience_department?: string | string[] | null;
  /** Company ID of the current employer. */
  exclude_active_experience_company_id?: number | number[] | null;
  /** Name of a current employer. */
  exclude_active_experience_company_name?: string | string[] | null;
  /** Industry of a current employer. */
  exclude_active_experience_company_industry?: string | string[] | null;
}

export interface MultiSourceEmployeePreview {
  id?: number;
  full_name?: string | null;
  headline?: string | null;
  location_full?: string | null;
  location_country?: string | null;
  connections_count?: number | null;
  followers_count?: number | null;
  company_name?: string | null;
  company_website?: string | null;
  company_industry?: string | null;
  active_experience_title?: string | null;
  active_experience_department?: string | null;
  active_experience_management_level?: string | null;
  company_hq_full_address?: string | null;
  company_hq_country?: string | null;
  _score?: number;
}

export interface MultiSourceEmployeeResponseModel {
  id?: number | null;
  parent_id?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  checked_at?: string | null;
  changed_at?: string | null;
  processed_at?: string | null;
  experience_change_last_identified_at?: string | null;
  is_deleted?: number | null;
  is_parent?: number | null;
  public_profile_id?: number | null;
  profile_score?: number | null;
  facebook_url?: string | null;
  twitter_url?: string | null;
  crunchbase_url?: string | null;
  website?: string | null;
  historical_ids?: number[] | null;
  full_name?: string | null;
  first_name?: string | null;
  first_name_initial?: string | null;
  middle_name?: string | null;
  middle_name_initial?: string | null;
  last_name?: string | null;
  last_name_initial?: string | null;
  headline?: string | null;
  summary?: string | null;
  picture_url?: string | null;
  location_country?: string | null;
  location_country_iso2?: string | null;
  location_country_iso3?: string | null;
  location_full?: string | null;
  location_regions?: string[] | null;
  location_city?: string | null;
  location_state?: string | null;
  location_latitude?: number | null;
  location_longitude?: number | null;
  interests?: string[] | null;
  inferred_skills?: string[] | null;
  historical_skills?: string[] | null;
  connections_count?: number | null;
  followers_count?: number | null;
  post_frequency_yearly?: number | null;
  posting_recency?: string | null;
  engagement_per_post?: number | null;
  influence_score?: number | null;
  total_posts_count?: number | null;
  comments_received_yearly?: number | null;
  reactions_received_yearly?: number | null;
  reposts_received_yearly?: number | null;
  post_frequency_change_percentage?: number | null;
  engagement_received_change_percentage?: number | null;
  post_activity_monthly?: PostActivityMonthlyItem[] | null;
  post_activity_monthly_inferred?: PostActivityMonthlyInferredItem[] | null;
  post_hashtags?: PostHashtagsItem[] | null;
  people_mentioned?: PeopleMentionedItem[] | null;
  companies_mentioned?: CompaniesMentionedItem[] | null;
  people_engaged_with?: PeopleEngagedWithItem[] | null;
  companies_engaged_with?: CompaniesEngagedWithItem[] | null;
  post_commenters?: PostCommentersItem[] | null;
  post_resharers?: PostResharersItem[] | null;
  post_reactors?: PostReactorsItem[] | null;
  services?: string | null;
  is_working?: number | null;
  active_experience_company_id?: number | null;
  active_experience_company_website?: string | null;
  active_experience_company_shorthand_name?: string | null;
  active_experience_company_logo_url?: string | null;
  active_experience_title?: string | null;
  active_experience_description?: string | null;
  active_experience_department?: string | null;
  active_experience_management_level?: string | null;
  is_decision_maker?: number | null;
  total_experience_duration_months?: number | null;
  total_experience_duration_months_breakdown_department?: TotalExperienceDurationMonthsBreakdownDepartmentItem[] | null;
  total_experience_duration_months_breakdown_management_level?: TotalExperienceDurationMonthsBreakdownManagementLevelItem[] | null;
  months_in_management?: number | null;
  tenure_stats?: TenureStats | null;
  internal_promotion_rate?: InternalPromotionRate | null;
  experience?: ExperienceItem[] | null;
  projected_base_salary_p25?: number | null;
  projected_base_salary_median?: number | null;
  projected_base_salary_p75?: number | null;
  projected_base_salary_period?: string | null;
  projected_base_salary_currency?: string | null;
  projected_base_salary_updated_at?: string | null;
  projected_additional_salary?: ProjectedAdditionalSalaryItem[] | null;
  projected_additional_salary_period?: string | null;
  projected_additional_salary_currency?: string | null;
  projected_additional_salary_updated_at?: string | null;
  projected_total_salary_p25?: number | null;
  projected_total_salary_median?: number | null;
  projected_total_salary_p75?: number | null;
  projected_total_salary_period?: string | null;
  projected_total_salary_currency?: string | null;
  projected_total_salary_updated_at?: string | null;
  last_graduation_date?: number | null;
  institution_ranking_score?: number | null;
  education_degrees?: string[] | null;
  education?: EducationItem[] | null;
  recommendations_count?: number | null;
  recommendations?: RecommendationsItem[] | null;
  activity?: ActivityItem[] | null;
  awards_count?: number | null;
  awards?: AwardsItem[] | null;
  courses?: CoursesItem[] | null;
  certifications_count?: number | null;
  certifications?: CertificationsItem[] | null;
  languages?: LanguageSItem[] | null;
  patents_count?: number | null;
  patents_topics?: string[] | null;
  patents?: PatentsItem[] | null;
  publications_count?: number | null;
  publications_topics?: string[] | null;
  publications?: PublicationSItem[] | null;
  projects_count?: number | null;
  projects_topics?: string[] | null;
  projects?: ProjectsItem[] | null;
  organizations?: OrganizationsItem[] | null;
  personal_investments?: PersonalInvestmentsItem[] | null;
  partner_investments?: PartnerInvestmentsItem[] | null;
  exits?: ExitsItem[] | null;
  events?: EventsItem[] | null;
  github_url?: string | null;
  github_username?: string | null;
  github_mapping_confidence?: number | null;
  github_contributions_count?: number | null;
  github_repos_summary?: GitHubReposSummaryItem[] | null;
  profile_root_field_changes_summary?: ProfileRootFieldChangesSummaryItem[] | null;
  profile_collection_field_changes_summary?: ProfileCollectionFieldChangesSummaryItem[] | null;
  experience_recently_started?: ExperienceRecentlyStartedItem[] | null;
  experience_recently_closed?: ExperienceRecentlyStartedItem[] | null;
}

export interface OrganizationsItem {
  organization_name?: string | null;
  position?: string | null;
  description?: string | null;
  date_from?: string | null;
  date_from_year?: number | null;
  date_from_month?: number | null;
  date_to?: string | null;
  date_to_year?: number | null;
  date_to_month?: number | null;
  order_in_profile?: number | null;
}

export interface PartnerInvestmentsItem {
  announced_date?: string | null;
  company_name?: string | null;
  lead_investor?: number | null;
  funding_round?: string | null;
  amount_raised?: number | null;
  investor_name?: string | null;
}

export interface PatentsItem {
  title?: string | null;
  status?: string | null;
  description?: string | null;
  patent_url?: string | null;
  date?: string | null;
  date_year?: number | null;
  date_month?: number | null;
  patent_number?: string | null;
  order_in_profile?: number | null;
}

export interface PeopleEngagedWithItem {
  id?: number | null;
  full_name?: string | null;
  shorthand_name?: string | null;
  profile_url?: string | null;
  posts_reacted_count?: number | null;
  posts_commented_count?: number | null;
  posts_reposted_count?: number | null;
  last_signal_date?: string | null;
  last_engaged_post_url?: string | null;
}

export interface PeopleMentionedItem {
  id?: number | null;
  full_name?: string | null;
  shorthand_name?: string | null;
  profile_url?: string | null;
  mentions_count?: number | null;
}

export interface PersonalInvestmentsItem {
  announced_date?: string | null;
  company_name?: string | null;
  lead_investor?: number | null;
  funding_round?: string | null;
  amount_raised?: number | null;
}

export interface PostActivityMonthlyInferredItem {
  month?: string | null;
  posts_count?: number | null;
  comments_received_count?: number | null;
  reactions_received_count?: number | null;
}

export interface PostActivityMonthlyItem {
  snapshot_date?: string | null;
  total_posts_count?: number | null;
}

export interface PostCommentersItem {
  id?: number | null;
  full_name?: string | null;
  shorthand_name?: string | null;
  profile_url?: string | null;
  total_comments_count?: number | null;
  posts_commented_count?: number | null;
  last_commented_date?: string | null;
  posts_commented?: PostsCommentedItem[] | null;
}

export interface PostHashtagsItem {
  hashtag?: string | null;
  posts_count?: number | null;
}

export interface PostReactorsItem {
  id?: number | null;
  full_name?: string | null;
  shorthand_name?: string | null;
  profile_url?: string | null;
  posts_reacted_count?: number | null;
  last_reacted_post_date?: string | null;
  last_reacted_post_url?: string | null;
}

export interface PostResharersItem {
  id?: number | null;
  full_name?: string | null;
  shorthand_name?: string | null;
  profile_url?: string | null;
  posts_reposted_count?: number | null;
  last_reposted_date?: string | null;
  last_reposted_post_url?: string | null;
}

export interface PostsCommentedItem {
  post_url?: string | null;
  post_date?: string | null;
  comments_count?: number | null;
}

export interface ProfileCollectionFieldChangesSummaryItem {
  field_name?: string | null;
  last_changed_at?: string | null;
}

export interface ProfileRootFieldChangesSummaryItem {
  field_name?: string | null;
  change_type?: string | null;
  last_changed_at?: string | null;
}

export interface ProjectedAdditionalSalaryItem {
  projected_additional_salary_type?: string | null;
  projected_additional_salary_p25?: number | null;
  projected_additional_salary_median?: number | null;
  projected_additional_salary_p75?: number | null;
}

export interface ProjectsItem {
  name?: string | null;
  description?: string | null;
  project_url?: string | null;
  date_from?: string | null;
  date_from_year?: number | null;
  date_from_month?: number | null;
  date_to?: string | null;
  date_to_year?: number | null;
  date_to_month?: number | null;
  order_in_profile?: number | null;
}

export interface PublicationSItem {
  title?: string | null;
  description?: string | null;
  publication_url?: string | null;
  publisher_names?: string[] | null;
  date?: string | null;
  date_year?: number | null;
  date_month?: number | null;
  order_in_profile?: number | null;
}

export interface RecommendationsItem {
  recommendation?: string | null;
  referee_full_name?: string | null;
  referee_url?: string | null;
  order_in_profile?: number | null;
}

export interface TenureStats {
  avg_tenure_months?: number | null;
  median_tenure?: number | null;
  current_tenure?: number | null;
  longest_tenure?: number | null;
}

export interface TotalExperienceDurationMonthsBreakdownDepartmentItem {
  department?: string | null;
  total_experience_duration_months?: number | null;
}

export interface TotalExperienceDurationMonthsBreakdownManagementLevelItem {
  management_level?: string | null;
  total_experience_duration_months?: number | null;
}

export interface ActivityItem {
  activity_url?: string | null;
  title?: string | null;
  action?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  order_in_profile?: number | null;
}

export interface EducationItem {
  id?: string | null;
  degree?: string | null;
  description?: string | null;
  institution_url?: string | null;
  institution_website?: string | null;
  institution_name?: string | null;
  institution_shorthand_name?: string | null;
  institution_id?: number | null;
  institution_full_address?: string | null;
  institution_country_iso2?: string | null;
  institution_country_iso3?: string | null;
  institution_regions?: string[] | null;
  institution_city?: string | null;
  institution_state?: string | null;
  institution_street?: string | null;
  institution_zipcode?: string | null;
  institution_logo_url?: string | null;
  date_from_year?: number | null;
  date_to_year?: number | null;
  activities_and_societies?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  order_in_profile?: number | null;
}

export interface ExperienceItem {
  id?: string | null;
  active_experience?: number | null;
  position_title?: string | null;
  department?: string | null;
  management_level?: string | null;
  location?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  description?: string | null;
  date_from?: string | null;
  date_from_year?: number | null;
  date_from_month?: number | null;
  date_to?: string | null;
  date_to_year?: number | null;
  date_to_month?: number | null;
  duration_months?: number | null;
  company_id?: number | null;
  company_name?: string | null;
  company_shorthand_name?: string | null;
  company_type?: string | null;
  company_founded_year?: number | null;
  company_followers_count?: number | null;
  company_website?: string | null;
  company_facebook_url?: string[] | null;
  company_twitter_url?: string[] | null;
  company_logo_url?: string | null;
  company_size_range?: string | null;
  company_employees_count?: number | null;
  company_industry?: string | null;
  company_categories_and_keywords?: string[] | null;
  company_annual_revenue_source_5?: number | null;
  company_annual_revenue_currency_source_5?: string | null;
  company_annual_revenue_source_1?: number | null;
  company_annual_revenue_currency_source_1?: string | null;
  company_employees_count_change_yearly_percentage?: number | null;
  company_last_funding_round_date?: string | null;
  company_last_funding_round_amount_raised?: number | null;
  company_hq_full_address?: string | null;
  company_hq_country?: string | null;
  company_hq_regions?: string[] | null;
  company_hq_country_iso2?: string | null;
  company_hq_country_iso3?: string | null;
  company_hq_city?: string | null;
  company_hq_state?: string | null;
  company_hq_street?: string | null;
  company_hq_zipcode?: string | null;
  company_last_updated_at?: string | null;
  company_stock_ticker?: CompanyStockTickerItem[] | null;
  company_is_b2b?: number | null;
  company_business_areas?: string[] | null;
  company_offerings?: string[] | null;
  company_is_saas?: number | null;
  company_business_model?: string[] | null;
  created_at?: string | null;
  updated_at?: string | null;
  order_in_profile?: number | null;
}

export type MultiSourceEmployeeBundle = "career_intelligence" | "core_employee_data" | "employer_information" | "social_influence";
