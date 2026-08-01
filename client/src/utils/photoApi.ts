import axios from "axios";
import { getAPIURL } from "./url";

/**
 * Extraction result from LLM vision API
 */
export interface ExtractionResult {
  vendor?: string;
  filament_name?: string;
  material?: string;
  diameter?: number;
  color?: string;
  weight?: number;
  spool_weight?: number;
  price?: number;
  currency?: string;
  confidence?: Record<string, number>;
  raw_text?: string;
  extraction_timestamp: string;
}

/**
 * Response from extract-from-photo endpoint
 */
export interface ExtractionResponse {
  success: boolean;
  data?: ExtractionResult;
  error?: string;
  llm_provider?: string;
  llm_model?: string;
  extraction_time_ms?: number;
}

/**
 * Upload photo and extract filament data using LLM vision API.
 *
 * Privacy: Photos are processed entirely in memory and never persisted.
 *
 * @param file - Photo file (JPEG, PNG, HEIC, WebP, max 10MB)
 * @returns Extraction results
 * @throws Error if upload fails, file too large, quota exceeded, etc.
 */
export const extractFromPhoto = async (file: File): Promise<ExtractionResponse> => {
  const formData = new FormData();
  formData.append("file", file);

  const response = await axios.post<ExtractionResponse>(
    `${getAPIURL()}/filament/extract-from-photo`,
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 60000, // 60s timeout (LLM can be slow)
    }
  );

  return response.data;
};
