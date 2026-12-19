-- Owner identity used to be "owner:<raw token>", so rows from different logins have
-- different owner_ids. Signed sessions use a single "owner:primary". Normalize existing rows
-- and merge tags that now share (owner_id, name), keeping the lowest id.

UPDATE bottles SET owner_id = 'owner:primary' WHERE owner_id LIKE 'owner:%';
UPDATE tags SET owner_id = 'owner:primary' WHERE owner_id LIKE 'owner:%';

-- Point every bottle_tags row at the surviving tag for its (owner_id, name).
INSERT OR IGNORE INTO bottle_tags (bottle_id, tag_id)
SELECT bt.bottle_id,
       (SELECT MIN(t2.id) FROM tags t2 WHERE t2.owner_id = t.owner_id AND t2.name = t.name)
FROM bottle_tags bt
JOIN tags t ON t.id = bt.tag_id;

DELETE FROM bottle_tags
WHERE tag_id NOT IN (SELECT MIN(id) FROM tags GROUP BY owner_id, name);

DELETE FROM tags
WHERE id NOT IN (SELECT MIN(id) FROM tags GROUP BY owner_id, name);
