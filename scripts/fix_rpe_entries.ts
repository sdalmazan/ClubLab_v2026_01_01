import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

// Load env vars
const envPath = path.resolve('c:/Users/dieci/ClubLab/v2026_01_02/.env.local');
const envConfig = dotenv.parse(fs.readFileSync(envPath));
for (const k in envConfig) {
  process.env[k] = envConfig[k];
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

const supabase = createClient(supabaseUrl, supabaseKey);

async function run() {
  console.log("Fetching RPE entries with null match_id but containing Match ID in notes...");
  const { data, error } = await supabase
    .from("rpe_entries")
    .select("id, player_id, date, notes")
    .filter("notes", "ilike", "%Check-out Partido (Match ID:%")
    .is("match_id", null);

  if (error) {
    console.error("Error fetching entries:", error);
    return;
  }

  console.log(`Found ${data.length} entries to fix.`);

  for (const entry of data) {
    const matchMatch = entry.notes?.match(/Match ID:\s*([^)]+)/);
    if (matchMatch && matchMatch[1]) {
      const matchId = matchMatch[1];
      console.log(`Updating entry ${entry.id} with match_id = ${matchId}`);
      
      // We also need the real date of the match to update the date column
      const { data: matchData } = await supabase
        .from("matches")
        .select("date, session_id")
        .eq("id", matchId)
        .single();
        
      if (matchData) {
        const updatePayload: any = { 
          match_id: matchId, 
          date: matchData.date 
        };
        if (matchData.session_id) {
          updatePayload.session_id = matchData.session_id;
        }

        const { error: updateErr } = await supabase
          .from("rpe_entries")
          .update(updatePayload)
          .eq("id", entry.id);

        if (updateErr) {
          console.error(`Error updating entry ${entry.id}:`, updateErr);
        } else {
          console.log(`Success updating entry ${entry.id}`);
        }
      }
    }
  }
  console.log("Done.");
}

run();
