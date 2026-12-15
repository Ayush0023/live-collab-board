-- Show the demo account as "Demo User". Only the display name changes; the login stays demo / demo1234.
UPDATE "User" SET "name" = 'Demo User' WHERE "username" = 'demo' AND "name" = 'Ayush';
