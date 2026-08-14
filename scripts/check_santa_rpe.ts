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
  const { data: players } = await supabase.from('players').select('id, first_name, last_name, sporting_name').ilike('sporting_name', '%Santa%');
  console.log("Players found:", players);

  if (players && players.length > 0) {
    const { data: rpe } = await supabase.from('rpe_entries').select('*').eq('player_id', players[0].id);
    console.log(`RPE entries for ${players[0].sporting_name}:`, rpe);
  } else {
    // try to find by first_name
    const { data: players2 } = await supabase.from('players').select('id, first_name, last_name, sporting_name').ilike('first_name', '%Santa%');
    console.log("Players found by first name:", players2);
    if (players2 && players2.length > 0) {
      const { data: rpe } = await supabase.from('rpe_entries').select('*').eq('player_id', players2[0].id);
      console.log(`RPE entries for ${players2[0].first_name}:`, rpe);
    }
  }
}

run();
