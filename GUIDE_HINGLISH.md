# Live Collab Board: Windows pe chalana aur GitHub pe daalna (Hinglish guide)

Ye project ek Trello jaisa real-time board hai. Ek banda card move kare, toh baaki sabko turant dikhta hai, refresh ke bina.

---

## 1. Ek baar install karo

1. **Node.js 20 ya 22 (LTS)**: https://nodejs.org se download karke install karo.
2. **Git**: https://git-scm.com/download/win se install karo.
3. **Database ke liye do raaste**, koi ek chuno:
   - **Docker Desktop** (easy): https://www.docker.com/products/docker-desktop/ . Install ke baad Docker Desktop khula rehna chahiye.
   - **PostgreSQL** seedha: https://www.postgresql.org/download/windows/ . Install karte waqt jo password doge (jaise `postgres`) yaad rakhna.
4. **VS Code** (code editor): https://code.visualstudio.com/

Check karne ke liye PowerShell kholo aur likho:

```powershell
node -v
git --version
```

Dono version dikhaye toh sab theek hai.

## 2. Project chalao (local)

Project folder VS Code mein kholo. Terminal kholo (`Ctrl + ~`).

**Step A: Database start karo**

Docker wale ho toh:

```powershell
docker compose up -d db
```

Seedha PostgreSQL wale ho toh pgAdmin ya psql mein do database banao: `collab` aur `collab_test`.

**Step B: Server**

```powershell
cd server
copy .env.example .env
npm install
npx prisma migrate dev
npm run db:seed
npm run dev
```

- Agar tumhara Postgres password `postgres` nahi hai, toh `.env` file mein `DATABASE_URL` aur `TEST_DATABASE_URL` wali lines mein apna password daal do.
- `npm run dev` ke baad "API + realtime on http://localhost:4000" dikhega. Ye terminal chalta chhod do.

**Step C: Client (naya terminal kholo, `+` button se)**

```powershell
cd client
npm install
npm run dev
```

Browser mein http://localhost:5173 kholo. Login: **demo / demo1234**.

**Real-time dekhne ke liye:** ek aur browser (ya Incognito window) kholo, wahan **neha / demo1234** se login karo, dono mein "Product launch" board kholo. Ek mein card drag karo, doosre mein turant move hoga. Upar avatars bhi dikhenge ki kaun online hai.

Baaki demo users: `aarav`, `priya` (members), `sam` (sirf dekh sakta hai). Password sabka `demo1234`.

## 3. Tests chalao

```powershell
cd server
npm test
cd ..\client
npm test
```

Server ke 36 aur client ke 19 tests pass hone chahiye. Server tests ke liye `collab_test` database chahiye.

## 4. Sab kuch Docker se (optional)

```powershell
docker compose up --build
docker compose exec app npm run db:seed
```

Phir http://localhost:4000 kholo. Isme server hi React app bhi serve karta hai.

## 5. GitHub pe daalna

> Ye steps tum khud karoge. Maine kuch bhi push nahi kiya hai.

1. https://github.com pe login karo, **New repository** banao, naam jaise `live-collab-board`. "Add README" tick **mat** karna (README already hai).
2. Project folder mein terminal kholo (root folder, jahan `README.md` hai):

```powershell
git init
git add .
git commit -m "Live Collab Board: real-time team task board"
git branch -M main
git remote add origin https://github.com/TUMHARA-USERNAME/live-collab-board.git
git push -u origin main
```

- `TUMHARA-USERNAME` ki jagah apna GitHub username likho.
- Pehli baar push pe GitHub login window aayegi, wahan sign in kar lena.
- `.gitignore` already hai, toh `node_modules` aur `.env` (passwords wali file) upload nahi honge. Push se pehle `git status` chala ke dekh lena ki `.env` list mein nahi hai.

## 6. Free mein live karna (jab chaho)

README ke "Deploy for free" section mein poore steps hain: **Neon** (free database) + **Render** (free hosting, websockets chalte hain). Short mein:

1. Neon pe project banao, connection string copy karo.
2. Render pe New Web Service, apna GitHub repo chuno, README wale build aur start commands daalo.
3. Environment variables daalo: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (32+ random characters), `CLIENT_ORIGIN` (tumhara Render URL).

Free Render pe app 15 minute koi na aaye toh so jaata hai, pehli baar khulne mein thoda time lagta hai.

## 7. Interview mein kya bolna hai (short)

- "Writes REST se hote hain, DB mein save hone ke baad server us board ke Socket.IO room mein event bhejta hai. Bhejne wale ko echo nahi jaata kyunki usne already optimistic update kar diya hota hai."
- "Card order ke liye fractional position use kiya, toh ek move mein sirf ek row update hoti hai."
- "Do log ek saath same card edit karein toh version number se conflict pakda jaata hai, data overwrite nahi hota."
- "Roles: owner, member, viewer. Server har request pe role check karta hai, sirf UI pe nahi."
- "Presence: kaun online hai aur kaun kaunsa card dekh raha hai, live dikhta hai."

## Problem aaye toh

- **`npx prisma migrate dev` pe error "Can't reach database"**: database chalu nahi hai. Docker Desktop khula hai? Ya Postgres service chal rahi hai? `.env` mein password sahi hai?
- **Port 4000 ya 5173 busy**: jo purana terminal chal raha hai use `Ctrl + C` se band karo.
- **Login ke baad turant logout**: server chal raha hai na (`npm run dev` server folder mein)?
- **PowerShell "running scripts is disabled"**: PowerShell admin mode mein ek baar `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` chalao, ya Command Prompt use karo.
