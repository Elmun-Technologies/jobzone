/**
 * Shared by the server lists and regional home RPC. Selection happens in
 * PostgREST, so descriptions, contact data and moderation fields never make
 * the trip for ordinary cards. Screening and import flags gate quick apply.
 */
export const JOB_CARD_COLUMNS =
  "id,status,title,company_id,company_name,company_logo_url,company_is_verified,category_name,job_type,working_model,schedule_pattern,night_shift,formalization,women_friendly,city,region,district,country,lat,lng,salary_min,salary_max,currency,salary_period,salary_gross,posted_at,expires_at,boost_active,boost_kind,require_cover_letter,screening_questions,source_url,source_name";
