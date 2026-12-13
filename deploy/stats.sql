.headers on
.mode column
SELECT activity AS lifetime, total FROM counters WHERE day = 'all';

SELECT day AS utc_day,
  sum(total) FILTER (WHERE activity = 'visitors') AS visitors,
  sum(total) FILTER (WHERE activity = 'players') AS players,
  sum(total) FILTER (WHERE activity = 'starts') AS starts,
  sum(total) FILTER (WHERE activity = 'finishes') AS finished,
  sum(total) FILTER (WHERE activity = 'recovered_finishes') AS recovered,
  sum(total) FILTER (WHERE activity IN ('hit', 'miss')) AS guesses,
  sum(total) FILTER (WHERE activity = 'hit') AS correct,
  sum(total) FILTER (WHERE activity = 'winner_hit') AS winners,
  round(1.0 * sum(total) FILTER (WHERE activity = 'points') /
    sum(total) FILTER (WHERE activity = 'finishes'), 1) AS average_score
FROM counters WHERE day != 'all' GROUP BY day ORDER BY day DESC LIMIT 30;

SELECT puzzle, activity, choice, sum(total) AS times_selected FROM counters
WHERE activity IN ('hit','miss','winner_hit','winner_miss')
GROUP BY puzzle, activity, choice ORDER BY puzzle DESC, times_selected DESC LIMIT 50;
