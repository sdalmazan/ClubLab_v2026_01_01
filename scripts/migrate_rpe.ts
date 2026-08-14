import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

const envPath = path.resolve('c:/Users/dieci/ClubLab/v2026_01_02/.env.local');
const envConfig = dotenv.parse(fs.readFileSync(envPath));
for (const k in envConfig) {
  process.env[k] = envConfig[k];
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

const supabase = createClient(supabaseUrl, supabaseKey);

async function run() {
  const sql = `
    ALTER TABLE rpe_entries ADD COLUMN IF NOT EXISTS date DATE;
    ALTER TABLE rpe_entries ADD COLUMN IF NOT EXISTS match_id UUID REFERENCES matches(id) ON DELETE CASCADE;
    
    -- Populate date from training_sessions if possible
    UPDATE rpe_entries re
    SET date = ts.date
    FROM training_sessions ts
    WHERE re.session_id = ts.id AND re.date IS NULL;
    
    -- Fallback date to created_at
    UPDATE rpe_entries
    SET date = created_at::DATE
    WHERE date IS NULL;
    
    ALTER TABLE rpe_entries ALTER COLUMN date SET NOT NULL;
    
    -- Drop old constraints and add new one
    ALTER TABLE rpe_entries DROP CONSTRAINT IF EXISTS rpe_entries_player_id_session_id_key;
    ALTER TABLE rpe_entries DROP CONSTRAINT IF EXISTS rpe_entries_player_id_date_key;
    ALTER TABLE rpe_entries ADD CONSTRAINT rpe_entries_player_id_date_key UNIQUE (player_id, date);
    
    -- Note: session_id can now be null if it's purely a match check-out without session_id
    ALTER TABLE rpe_entries ALTER COLUMN session_id DROP NOT NULL;
  `;

  // Use a hack to execute raw SQL via RPC if we have one, or just try to insert it using the REST api if not?
  // Since we are running outside the DB, we can't easily run arbitrary DDL via Supabase standard client unless there's an RPC like 'exec_sql'.
  // Often there is no exec_sql.
  console.log("SQL to execute:\n", sql);
}

run();
