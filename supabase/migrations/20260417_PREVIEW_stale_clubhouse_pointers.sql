-- READ-ONLY preview for migration 20260417.
-- Safe to run anytime. Does not modify data.
-- Lists manager accounts whose managers.clubhouse_id would be cleared.
--
-- Legitimate owners / active staff MUST NOT appear in this result
-- (they have a matching clubhouse_managers row).

SELECT
  m.id,
  m.username,
  m.email,
  m.clubhouse_id,
  c.name AS pointed_clubhouse_name,
  EXISTS (
    SELECT 1
    FROM public.clubhouse_managers cm
    WHERE cm.manager_id = m.id
  ) AS has_any_membership,
  EXISTS (
    SELECT 1
    FROM public.clubhouse_managers cm
    WHERE cm.manager_id = m.id
      AND cm.clubhouse_id = m.clubhouse_id
  ) AS has_membership_for_pointer
FROM public.managers m
LEFT JOIN public.clubhouses c ON c.id = m.clubhouse_id
WHERE m.clubhouse_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.clubhouse_managers cm
    WHERE cm.manager_id = m.id
      AND cm.clubhouse_id = m.clubhouse_id
  )
ORDER BY m.username;
