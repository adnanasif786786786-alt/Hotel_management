# HotelRes – Hotel Reservation System

Java backend + MySQL database + modern web UI.

## Features
- Rooms (Standard, Deluxe, Suite) with live availability by date
- Reservation with guest details, room selection, add-ons and live price preview
- Weekend (+20%) and peak-season (+50%) pricing, same rules as before
- Check-in, check-out, cancellation (24-hour rule, refund) and itemized invoice
- Edit a booking (guest, dates, room, add-ons) with the price worked out again, and
  permanent delete for the administrator
- Dashboard with stats, bookings list with search and status filters
- Light / dark theme, print-friendly invoice

## Setup

1. **MySQL**: XAMPP Control Panel se MySQL start karein.
   Database (`hotel_db`) aur tables app khud bana leta hai (`db/schema.sql`).
2. **JDK 17+** install karein (PATH mein `javac` aur `java` honi chahiye).
3. **Settings**: `db.properties.example` ki copy bana kar `db.properties`
   rakhein, phir usmein host, user aur password set karein:
   ```
   copy db.properties.example db.properties
   ```
   XAMPP ka default: user `root`, password khali. `db.properties` git se
   ignored hai, is liye aapka asli password kabhi commit nahi hota.
   File na ho to app wohi defaults use kar leta hai.
4. **Run**: `run.bat` double-click karein, ya terminal mein:
   ```
   run.bat
   ```
5. Browser mein kholein: **http://localhost:8080**

## Structure
- `src/` – Java code
  - `Main.java` – entry point (DB init + web server)
  - `WebServer.java` – HTTP server, JSON API and static files
  - `ReservationFacade.java` – business rules (booking, check-in/out, cancel)
  - `HotelRepository.java`, `Database.java` – MySQL access (JDBC)
  - `PricingService`, `PricingStrategy*`, `PeakSeason`, `OffSeason`, `WeekendPricing` – pricing
- `db/schema.sql` – tables and seed rooms
- `db.properties.example` – settings template (copy to `db.properties`)
- `web/` – UI (`index.html`, `styles.css`, `app.js`)
- `lib/` – MySQL Connector/J driver

## API (short)
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/rooms` | all rooms |
| GET | `/api/rooms/available?checkIn&checkOut[&exclude]` | free rooms for dates (`exclude` = a booking that should not block its own room) |
| GET | `/api/quote?roomNumber&checkIn&checkOut&addon=` | price preview |
| GET | `/api/bookings`, `/api/bookings/{id}` | bookings |
| POST | `/api/bookings` | create booking |
| POST | `/api/bookings/{id}/checkin` `checkout` `cancel` | status actions |
| POST | `/api/bookings/{id}/update` | edit guest, dates, room and add-ons (price recalculated) |
| POST | `/api/bookings/{id}/delete` | delete a booking for good (administrator only) |
| GET | `/api/stats` | dashboard numbers |
