// src/types.ts
export type Row = {
  motif?: string;
  year?: number;
  week?: number;
  date?: string;          // 'YYYY-MM-DD'
  age_group?: string;
  dep_code?: string;
  dep_name?: string;
  region_code?: string;
  region_name?: string;
  taux_passages?: number;
  taux_hosp?: number;
  taux_sos?: number;
};

export type Filters = {
  year: number[];
  week: number[];
  age_group: string[];
  region_name: string[];
  region_code: string[];
  dep_name: string[];
  dep_code: string[];
  motif: string[];
  date_from?: string;   // optional
  date_to?: string;     // optional
  limit?: number;
  offset?: number;
};

export enum Ages {
  '05-14 ans', 
  '00-04 ans',
  '15-64 ans',
  '65+'
};


