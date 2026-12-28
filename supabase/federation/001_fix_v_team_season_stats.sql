-- Federation DB (Statistics_DB): Exclude unplayed (-1 / -1 or NULL) fixtures from v_team_season_stats

CREATE OR REPLACE VIEW public.v_team_season_stats AS
SELECT
  m.competition,
  m.season,
  t.team_name,
  count(DISTINCT m.id) AS partidos,
  sum(
    CASE
      WHEN (t.is_home AND m.home_score > m.away_score)
        OR (NOT t.is_home AND m.away_score > m.home_score) THEN 1
      ELSE 0
    END
  ) AS victorias,
  sum(
    CASE
      WHEN m.home_score = m.away_score THEN 1
      ELSE 0
    END
  ) AS empates,
  sum(
    CASE
      WHEN (t.is_home AND m.home_score < m.away_score)
        OR (NOT t.is_home AND m.away_score < m.home_score) THEN 1
      ELSE 0
    END
  ) AS derrotas,
  sum(
    CASE
      WHEN t.is_home THEN m.home_score
      ELSE m.away_score
    END
  ) AS goles_favor,
  sum(
    CASE
      WHEN t.is_home THEN m.away_score
      ELSE m.home_score
    END
  ) AS goles_contra
FROM stat_matches m
CROSS JOIN LATERAL (
  VALUES (m.home_team, true), (m.away_team, false)
) t(team_name, is_home)
WHERE m.home_score IS NOT NULL
  AND m.home_score >= 0
  AND m.away_score IS NOT NULL
  AND m.away_score >= 0
GROUP BY m.competition, m.season, t.team_name;
