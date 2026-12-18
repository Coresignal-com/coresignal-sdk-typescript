import type { PostCompanyResponseModel } from "./types/company-post";
import type { PostEmployeeResponseModel } from "./types/employee-post";

/**
 * A company post, as `client.companyPost.collect` returns it: `PostCompanyResponseModel` from
 * `coresignal/types/company-post`, with the post's ID as a string.
 */
export interface CompanyPostRecord extends Omit<PostCompanyResponseModel, "id"> {
  /** The post's ID, as a string of the digits the API sent, since it is longer than a number holds exactly. */
  id?: string | null;
}

/**
 * An employee post, as `client.employeePost.collect` returns it: `PostEmployeeResponseModel` from
 * `coresignal/types/employee-post`, with the post's ID as a string.
 */
export interface EmployeePostRecord extends Omit<PostEmployeeResponseModel, "id"> {
  /** The post's ID, as a string of the digits the API sent, since it is longer than a number holds exactly. */
  id?: string | null;
}

/** A synonym that semantic search added to the query. */
export interface InjectedSynonym {
  /** The field the synonym was added to. */
  field?: string;
  /** The term in the query. */
  original?: string;
  /** The synonym that was added. */
  synonym?: string;
  /** How confident the match is, from 0 to 1. */
  score?: number;
  /** Whether the score was boosted. */
  boosted?: boolean;
}

/** What semantic search did to the query. */
export interface SemanticSearchMetadata {
  /** The minimum confidence score a synonym needed. */
  threshold?: number;
  /** The synonyms that were added. */
  synonyms_injected?: InjectedSynonym[];
}

/** The body of a semantic search response. */
export interface SemanticSearchResult {
  /** What semantic search did to the query. */
  metadata?: SemanticSearchMetadata;
  /** IDs of the matching records. */
  results?: number[];
}

/** A Bulk Collect request the API has accepted. */
export interface DataRequestCreated {
  /** The request's ID, to get its files with `client.dataRequests`. */
  request_id?: string;
}

/** The files of a Bulk Collect request. */
export interface DataRequestFiles {
  /** The names of the files to download. It is missing while the data is being prepared. */
  data_request_files?: string[];
}

/** How Agentic Search generates a query: `"fast"`, optimized for speed, or `"advanced"`, for more complex prompts. */
export type AgenticSearchMode = "fast" | "advanced";

/** The data an Agentic Search query searches: employee, company or job data. */
export type AgenticSearchEntity = "employee" | "company" | "job";
