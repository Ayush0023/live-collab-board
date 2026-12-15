-- Show the demo account as "Ayush" instead of "Demo User". Only the display name changes; the login stays demo / demo1234.
UPDATE "User" SET "name" = 'Ayush' WHERE "username" = 'demo' AND "name" = 'Demo User';
