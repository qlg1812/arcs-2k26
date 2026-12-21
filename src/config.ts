// Classement en ligne (Supabase). L'URL et la clé « anon » sont publiques par nature (elles finissent dans
// l'appli) : la sécurité est assurée côté base (supabase/schema.sql). Les variables d'environnement
// VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY / VITE_GROUP_CODE, si présentes au build, ont la priorité.
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';
export const GROUP_CODE = 'arcs2k26';
