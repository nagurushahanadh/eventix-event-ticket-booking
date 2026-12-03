import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const request = require("supertest");
const bcrypt = require("bcryptjs");
const app = require("../src/app");
const { pool } = require("../src/config/db");
const { expireHolds } = require("../src/services/hold.service");

const REQUIRED_TITLES = [
  "Pushpa 2: The Rule",
  "Kalki 2898 AD",
  "Devara: Part 1",
  "Salaar: Part 1 – Ceasefire",
  "Jawan",
  "Animal",
  "Pathaan",
  "Stree 2",
  "Interstellar",
  "Oppenheimer",
  "Dune: Part Two",
  "Avengers: Endgame",
];

async function assertInventoryInvariant(showId, expectedCapacity) {
  const apiRes = await request(app).get(`/api/shows/${showId}/seats`);
  expect(apiRes.status).toBe(200);

  const { capacity, available, held, booked, seats } = apiRes.body;
  expect(capacity).toBe(expectedCapacity);
  expect(seats).toHaveLength(expectedCapacity);
  expect(available + held + booked).toBe(capacity);
  expect(available).toBe(capacity - held - booked);

  const dbCheck = await pool.query(
    `SELECT
       COUNT(*)::int AS capacity,
       COUNT(*) FILTER (WHERE "status" = 'AVAILABLE')::int AS available,
       COUNT(*) FILTER (WHERE "status" = 'HELD')::int AS held,
       COUNT(*) FILTER (WHERE "status" = 'BOOKED')::int AS booked
     FROM "ShowSeat"
     WHERE "showId" = $1`,
    [showId]
  );
  const row = dbCheck.rows[0];
  expect(row.capacity).toBe(expectedCapacity);
  expect(row.available).toBe(available);
  expect(row.held).toBe(held);
  expect(row.booked).toBe(booked);
  expect(row.available + row.held + row.booked).toBe(row.capacity);

  return apiRes.body;
}

describe("CineVerse Backend Integration & Concurrency Suite", () => {
  const createdUserIds = [];
  const createdMovieIds = [];
  const createdShowIds = [];

  let userA;
  let userB;
  let userC;
  let organiserUser;
  let targetShowId;
  let testSeats = [];
  let defaultScreenId;

  beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const regA = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Vitest User A",
        email: `vitest.a.${suffix}@example.com`,
        password: "Password123!",
      });
    expect(regA.status).toBe(201);
    userA = { token: regA.body.token, id: regA.body.user.id };
    createdUserIds.push(userA.id);

    const regB = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Vitest User B",
        email: `vitest.b.${suffix}@example.com`,
        password: "Password123!",
      });
    expect(regB.status).toBe(201);
    userB = { token: regB.body.token, id: regB.body.user.id };
    createdUserIds.push(userB.id);

    const regC = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Vitest User C",
        email: `vitest.c.${suffix}@example.com`,
        password: "Password123!",
      });
    expect(regC.status).toBe(201);
    userC = { token: regC.body.token, id: regC.body.user.id };
    createdUserIds.push(userC.id);

    // Provision an isolated test ORGANISER directly in DB and log in via API
    const orgId = randomUUID();
    const orgEmail = `vitest.org.${suffix}@example.com`;
    const orgHash = await bcrypt.hash("OrganiserPass123!", 10);
    await pool.query(
      `INSERT INTO "User" ("id", "name", "email", "passwordHash", "role", "createdAt", "updatedAt")
       VALUES ($1, 'Vitest Organiser', $2, $3, 'ORGANISER', NOW(), NOW())`,
      [orgId, orgEmail, orgHash]
    );
    createdUserIds.push(orgId);

    const orgLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: orgEmail, password: "OrganiserPass123!" });
    expect(orgLogin.status).toBe(200);
    expect(orgLogin.body.user.role).toBe("ORGANISER");
    organiserUser = { token: orgLogin.body.token, id: orgId };

    const showsRes = await request(app).get("/api/movies/tmdb-interstellar/shows");
    expect(showsRes.status).toBe(200);
    expect(showsRes.body.shows.length).toBeGreaterThan(0);
    targetShowId = showsRes.body.shows[0].id;

    const seatsRes = await request(app).get(`/api/shows/${targetShowId}/seats`);
    expect(seatsRes.status).toBe(200);
    defaultScreenId = seatsRes.body.show.screenId;
    testSeats = seatsRes.body.seats.filter((s) => s.status === "AVAILABLE");
    expect(testSeats.length).toBeGreaterThanOrEqual(4);
  }, 30000);

  afterAll(async () => {
    const allShowIdsRes =
      createdMovieIds.length > 0
        ? await pool.query(
            `SELECT "id" FROM "Show"
             WHERE "id" = ANY($1::text[]) OR "movieId" = ANY($2::text[])`,
            [createdShowIds, createdMovieIds]
          )
        : { rows: createdShowIds.map((id) => ({ id })) };
    const allShowIds = Array.from(
      new Set([
        ...createdShowIds,
        ...allShowIdsRes.rows.map((r) => r.id),
      ])
    );

    if (allShowIds.length > 0) {
      await pool.query(
        `UPDATE "ShowSeat"
         SET "status" = 'AVAILABLE', "bookingId" = NULL, "holdId" = NULL
         WHERE "showId" = ANY($1::text[])`,
        [allShowIds]
      );
      await pool.query(
        `DELETE FROM "IdempotencyKey"
         WHERE "bookingId" IN (
           SELECT "id" FROM "Booking" WHERE "showId" = ANY($1::text[])
         )`,
        [allShowIds]
      );
      await pool.query(
        `DELETE FROM "BookingSeat"
         WHERE "bookingId" IN (
           SELECT "id" FROM "Booking" WHERE "showId" = ANY($1::text[])
         )`,
        [allShowIds]
      );
      await pool.query(
        `DELETE FROM "Booking" WHERE "showId" = ANY($1::text[])`,
        [allShowIds]
      );
      await pool.query(
        `DELETE FROM "Hold" WHERE "showId" = ANY($1::text[])`,
        [allShowIds]
      );
      await pool.query(
        `DELETE FROM "ShowSeat" WHERE "showId" = ANY($1::text[])`,
        [allShowIds]
      );
      await pool.query(
        `DELETE FROM "Show" WHERE "id" = ANY($1::text[])`,
        [allShowIds]
      );
    }

    if (createdMovieIds.length > 0) {
      await pool.query(
        `DELETE FROM "Movie" WHERE "id" = ANY($1::text[])`,
        [createdMovieIds]
      );
    }

    if (createdUserIds.length > 0) {
      await pool.query(
        `UPDATE "ShowSeat"
         SET "status" = 'AVAILABLE', "bookingId" = NULL, "holdId" = NULL
         WHERE "bookingId" IN (
           SELECT "id" FROM "Booking" WHERE "userId" = ANY($1::text[])
         ) OR "holdId" IN (
           SELECT "id" FROM "Hold" WHERE "userId" = ANY($1::text[])
         )`,
        [createdUserIds]
      );
      await pool.query(
        `DELETE FROM "IdempotencyKey" WHERE "userId" = ANY($1::text[])`,
        [createdUserIds]
      );
      await pool.query(
        `DELETE FROM "BookingSeat"
         WHERE "bookingId" IN (
           SELECT "id" FROM "Booking" WHERE "userId" = ANY($1::text[])
         )`,
        [createdUserIds]
      );
      await pool.query(
        `DELETE FROM "Booking" WHERE "userId" = ANY($1::text[])`,
        [createdUserIds]
      );
      await pool.query(
        `DELETE FROM "Hold" WHERE "userId" = ANY($1::text[])`,
        [createdUserIds]
      );
      await pool.query(
        `DELETE FROM "User" WHERE "id" = ANY($1::text[])`,
        [createdUserIds]
      );
    }
    await pool.end();
  }, 60000);

  // =========================================================
  // Preserved Original 7 Tests
  // =========================================================

  it("returns healthy database status", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.database).toBe("connected");
  }, 30000);

  it("exposes all 12 real-world movies with OMDb metadata and posters across Telugu, Hindi, and English", async () => {
    const res = await request(app).get("/api/movies");
    expect(res.status).toBe(200);

    const byTitle = new Map(res.body.movies.map((m) => [m.title, m]));
    for (const title of REQUIRED_TITLES) {
      const movie = byTitle.get(title);
      expect(movie, `Missing movie ${title}`).toBeTruthy();
      expect(movie.posterUrl).toMatch(/^https?:\/\//);
      expect(movie.rating).toBeGreaterThan(0);
      expect(movie.ratingSource).toBe("OMDb");
      expect(movie.duration).toBeGreaterThan(60);
      expect(movie.genre).not.toBe("Awaiting Metadata Sync");
    }
  }, 30000);

  it("enforces 60-seat inventory (A-F x 1-10) and tier pricing", async () => {
    const res = await request(app).get(`/api/shows/${targetShowId}/seats`);
    expect(res.status).toBe(200);
    expect(res.body.capacity).toBe(60);
    expect(res.body.seats).toHaveLength(60);
    expect(res.body.show.movieTitle).toBe("Interstellar");

    const regular = res.body.seats.filter((s) => s.type === "REGULAR");
    const premium = res.body.seats.filter((s) => s.type === "PREMIUM");
    const recliner = res.body.seats.filter((s) => s.type === "RECLINER");

    expect(regular).toHaveLength(30);
    expect(premium).toHaveLength(20);
    expect(recliner).toHaveLength(10);
    expect(regular[0].price).toBe(15000);
    expect(premium[0].price).toBe(25000);
    expect(recliner[0].price).toBe(35000);
  }, 30000);

  it("has zero overlapping screenings on any screen (including 30-min cleaning interval)", async () => {
    const res = await pool.query(
      `SELECT sh."screenId", sh."startTime", sh."endTime", m."duration"
       FROM "Show" sh
       JOIN "Movie" m ON m."id" = sh."movieId"
       ORDER BY sh."screenId", sh."startTime"`
    );

    const byScreen = new Map();
    for (const row of res.rows) {
      const start = new Date(row.startTime).getTime();
      const end = new Date(row.endTime).getTime();
      expect(Math.round((end - start) / 60000)).toBe(row.duration);
      if (!byScreen.has(row.screenId)) byScreen.set(row.screenId, []);
      byScreen.get(row.screenId).push({ start, end });
    }

    const cleaningBufferMs = 30 * 60000;
    for (const [, intervals] of byScreen.entries()) {
      for (let i = 1; i < intervals.length; i++) {
        expect(intervals[i].start).toBeGreaterThanOrEqual(
          intervals[i - 1].end + cleaningBufferMs
        );
      }
    }
  }, 30000);

  it("prevents double booking under concurrent hold requests", async () => {
    const contestedSeat = testSeats[0];

    const [resA, resB] = await Promise.all([
      request(app)
        .post("/api/holds")
        .set("Authorization", `Bearer ${userA.token}`)
        .send({ showId: targetShowId, seatIds: [contestedSeat.id] }),
      request(app)
        .post("/api/holds")
        .set("Authorization", `Bearer ${userB.token}`)
        .send({ showId: targetShowId, seatIds: [contestedSeat.id] }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const winnerRes = resA.status === 201 ? resA : resB;
    const winnerToken = resA.status === 201 ? userA.token : userB.token;

    const cleanup = await request(app)
      .delete(`/api/holds/${winnerRes.body.hold.id}`)
      .set("Authorization", `Bearer ${winnerToken}`);
    expect(cleanup.status).toBe(200);
  }, 45000);

  it("confirms booking idempotently, includes poster metadata, and recovers seats on cancellation", async () => {
    const seat = testSeats[1];
    const holdRes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ showId: targetShowId, seatIds: [seat.id] });
    expect(holdRes.status).toBe(201);
    const holdId = holdRes.body.hold.id;

    const idemKey = randomUUID();
    const confirm1 = await request(app)
      .post("/api/bookings/confirm")
      .set("Authorization", `Bearer ${userA.token}`)
      .set("Idempotency-Key", idemKey)
      .send({ holdId });
    expect(confirm1.status).toBe(201);
    expect(confirm1.body.reused).toBe(false);

    const confirm2 = await request(app)
      .post("/api/bookings/confirm")
      .set("Authorization", `Bearer ${userA.token}`)
      .set("Idempotency-Key", idemKey)
      .send({ holdId });
    expect(confirm2.status).toBe(200);
    expect(confirm2.body.reused).toBe(true);
    expect(confirm2.body.booking.id).toBe(confirm1.body.booking.id);

    const listRes = await request(app)
      .get("/api/bookings")
      .set("Authorization", `Bearer ${userA.token}`);
    expect(listRes.status).toBe(200);
    const booking = listRes.body.bookings.find(
      (b) => b.id === confirm1.body.booking.id
    );
    expect(booking).toBeTruthy();
    expect(booking.movieTitle).toBe("Interstellar");
    expect(booking).toHaveProperty("posterUrl");

    const cancelRes = await request(app)
      .delete(`/api/bookings/${booking.id}`)
      .set("Authorization", `Bearer ${userA.token}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.booking.status).toBe("CANCELLED");

    const seatsAfter = await request(app).get(
      `/api/shows/${targetShowId}/seats`
    );
    const recoveredSeat = seatsAfter.body.seats.find((s) => s.id === seat.id);
    expect(recoveredSeat.status).toBe("AVAILABLE");
  }, 45000);

  it("releases seats when a hold expires", async () => {
    const seat = testSeats[2];
    const holdRes = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${userB.token}`)
      .send({ showId: targetShowId, seatIds: [seat.id] });
    expect(holdRes.status).toBe(201);
    const holdId = holdRes.body.hold.id;

    await pool.query(
      `UPDATE "Hold"
       SET "expiresAt" = clock_timestamp() - INTERVAL '5 seconds'
       WHERE "id" = $1`,
      [holdId]
    );

    const expiredCount = await expireHolds();
    expect(expiredCount).toBeGreaterThanOrEqual(1);

    const seatsAfter = await request(app).get(
      `/api/shows/${targetShowId}/seats`
    );
    const releasedSeat = seatsAfter.body.seats.find((s) => s.id === seat.id);
    expect(releasedSeat.status).toBe("AVAILABLE");
  }, 45000);

  // =========================================================
  // Task 3 & Task 4: Organiser, Active Holds, Concurrency & G1-G5
  // =========================================================

  it("blocks ordinary attendees from organiser endpoints and prevents role escalation on signup", async () => {
    const futureStart = new Date("2028-07-01T14:00:00.000Z").toISOString();

    const attendeeCreate = await request(app)
      .post("/api/organiser/events")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({
        movieTitle: "Unauthorised Screening",
        language: "English",
        duration: 120,
        screenId: defaultScreenId,
        startTime: futureStart,
        capacity: 20,
        basePrice: 15000,
      });
    expect(attendeeCreate.status).toBe(403);

    const attendeeCtx = await request(app)
      .get("/api/organiser/context")
      .set("Authorization", `Bearer ${userA.token}`);
    expect(attendeeCtx.status).toBe(403);

    const unauthCreate = await request(app)
      .post("/api/organiser/events")
      .send({
        movieTitle: "Unauthenticated Screening",
        duration: 120,
        screenId: defaultScreenId,
        startTime: futureStart,
        capacity: 20,
        basePrice: 15000,
      });
    expect(unauthCreate.status).toBe(401);

    // Public registration must ignore any supplied role field
    const escalationEmail = `escalation.${Date.now()}@example.com`;
    const regEscalation = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Regular Attendee",
        email: escalationEmail,
        password: "Password123!",
        role: "ORGANISER",
      });
    expect(regEscalation.status).toBe(201);
    expect(regEscalation.body.user.role).toBe("CUSTOMER");
    createdUserIds.push(regEscalation.body.user.id);
  }, 20000);

  it("allows an organiser to create an event, enforces capacity, prevents overlaps, and exposes it in browsing", async () => {
    const startIso = new Date("2028-08-15T12:00:00.000Z").toISOString();
    const uniqueTitle = `Organiser Premiere ${Date.now()}`;

    const createRes = await request(app)
      .post("/api/organiser/events")
      .set("Authorization", `Bearer ${organiserUser.token}`)
      .send({
        movieTitle: uniqueTitle,
        language: "English",
        genre: "Drama",
        duration: 120,
        description: "Isolated organiser test screening event.",
        screenId: defaultScreenId,
        startTime: startIso,
        capacity: 15,
        basePrice: 20000,
      });

    expect(createRes.status).toBe(201);
    const createdMovie = createRes.body.movie;
    const createdShow = createRes.body.show;
    createdMovieIds.push(createdMovie.id);
    createdShowIds.push(createdShow.id);

    expect(createdShow.capacity).toBe(15);
    expect(createdShow.availableSeats).toBe(15);

    // Verify exact seat inventory matches capacity
    await assertInventoryInvariant(createdShow.id, 15);

    // Verify newly created event appears in browsing results
    const moviesRes = await request(app).get("/api/movies");
    expect(moviesRes.status).toBe(200);
    expect(moviesRes.body.movies.some((m) => m.id === createdMovie.id)).toBe(true);

    const movieShowsRes = await request(app).get(
      `/api/movies/${createdMovie.id}/shows`
    );
    expect(movieShowsRes.status).toBe(200);
    expect(movieShowsRes.body.shows).toHaveLength(1);
    expect(movieShowsRes.body.shows[0].capacity).toBe(15);
    expect(movieShowsRes.body.shows[0].availableSeats).toBe(15);

    // Reject overlapping screening within 30-minute cleaning interval
    const overlapIso = new Date("2028-08-15T14:15:00.000Z").toISOString();
    const overlapRes = await request(app)
      .post("/api/organiser/events")
      .set("Authorization", `Bearer ${organiserUser.token}`)
      .send({
        movieId: createdMovie.id,
        screenId: defaultScreenId,
        startTime: overlapIso,
        capacity: 15,
        basePrice: 20000,
      });
    expect(overlapRes.status).toBe(409);
  }, 45000);

  it("handles multi-seat holds, last-seat contention, capacity ceiling concurrency, and atomic rollback", async () => {
    const startIso = new Date("2028-09-10T10:00:00.000Z").toISOString();
    const eventRes = await request(app)
      .post("/api/organiser/events")
      .set("Authorization", `Bearer ${organiserUser.token}`)
      .send({
        movieTitle: `Capacity Stress ${Date.now()}`,
        language: "Telugu",
        genre: "Action",
        duration: 120,
        screenId: defaultScreenId,
        startTime: startIso,
        capacity: 10,
        basePrice: 15000,
      });
    expect(eventRes.status).toBe(201);
    const showId = eventRes.body.show.id;
    createdMovieIds.push(eventRes.body.movie.id);
    createdShowIds.push(showId);

    const initial = await assertInventoryInvariant(showId, 10);
    const allSeats = initial.seats;

    // User A holds 3 seats
    const multiHold = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ showId, seatIds: allSeats.slice(0, 3).map((s) => s.id) });
    expect(multiHold.status).toBe(201);
    await assertInventoryInvariant(showId, 10);

    // Failed transaction with mix of available & already-held seat must leave available seats untouched
    const partialAttempt = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${userB.token}`)
      .send({
        showId,
        seatIds: [allSeats[3].id, allSeats[0].id],
      });
    expect(partialAttempt.status).toBe(409);
    const afterFailed = await assertInventoryInvariant(showId, 10);
    expect(afterFailed.seats.find((s) => s.id === allSeats[3].id).status).toBe(
      "AVAILABLE"
    );

    // User B holds seats 3..8 (6 seats), leaving seat 9 as the single last available seat
    const sixHold = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${userB.token}`)
      .send({ showId, seatIds: allSeats.slice(3, 9).map((s) => s.id) });
    expect(sixHold.status).toBe(201);
    const beforeLast = await assertInventoryInvariant(showId, 10);
    expect(beforeLast.available).toBe(1);

    // Two users race for the last available seat
    const lastSeatId = allSeats[9].id;
    const [race1, race2] = await Promise.all([
      request(app)
        .post("/api/holds")
        .set("Authorization", `Bearer ${userA.token}`)
        .send({ showId, seatIds: [lastSeatId] }),
      request(app)
        .post("/api/holds")
        .set("Authorization", `Bearer ${userC.token}`)
        .send({ showId, seatIds: [lastSeatId] }),
    ]);
    expect([race1.status, race2.status].sort((a, b) => a - b)).toEqual([201, 409]);

    const fullState = await assertInventoryInvariant(showId, 10);
    expect(fullState.available).toBe(0);
    expect(fullState.held).toBe(10);

    // Cancel all holds cleanly so seats recover to 10/10 available
    const lastWinnerToken = race1.status === 201 ? userA.token : userC.token;
    const lastWinnerHoldId =
      race1.status === 201 ? race1.body.hold.id : race2.body.hold.id;
    await request(app)
      .delete(`/api/holds/${multiHold.body.hold.id}`)
      .set("Authorization", `Bearer ${userA.token}`);
    await request(app)
      .delete(`/api/holds/${sixHold.body.hold.id}`)
      .set("Authorization", `Bearer ${userB.token}`);
    await request(app)
      .delete(`/api/holds/${lastWinnerHoldId}`)
      .set("Authorization", `Bearer ${lastWinnerToken}`);

    const recovered = await assertInventoryInvariant(showId, 10);
    expect(recovered.available).toBe(10);

    // Multiple concurrent requests attempting to exceed total capacity (3 groups of 5 on 10-seat show)
    const [burst1, burst2, burst3] = await Promise.all([
      request(app)
        .post("/api/holds")
        .set("Authorization", `Bearer ${userA.token}`)
        .send({ showId, seatIds: allSeats.slice(0, 5).map((s) => s.id) }),
      request(app)
        .post("/api/holds")
        .set("Authorization", `Bearer ${userB.token}`)
        .send({ showId, seatIds: allSeats.slice(3, 8).map((s) => s.id) }),
      request(app)
        .post("/api/holds")
        .set("Authorization", `Bearer ${userC.token}`)
        .send({ showId, seatIds: allSeats.slice(5, 10).map((s) => s.id) }),
    ]);

    const burstSuccesses = [burst1, burst2, burst3].filter((r) => r.status === 201);
    const totalHeldFromBurst = burstSuccesses.reduce(
      (sum, r) => sum + r.body.hold.seatIds.length,
      0
    );
    expect(totalHeldFromBurst).toBeLessThanOrEqual(10);
    const afterBurst = await assertInventoryInvariant(showId, 10);
    expect(afterBurst.held).toBe(totalHeldFromBurst);
  }, 90000);

  it("enforces concurrent confirmation idempotency, key mismatch rejection, ownership isolation, and expiry rejection", async () => {
    const startIso = new Date("2028-10-12T15:00:00.000Z").toISOString();
    const eventRes = await request(app)
      .post("/api/organiser/events")
      .set("Authorization", `Bearer ${organiserUser.token}`)
      .send({
        movieTitle: `Idempotency & Ownership ${Date.now()}`,
        language: "Hindi",
        genre: "Thriller",
        duration: 130,
        screenId: defaultScreenId,
        startTime: startIso,
        capacity: 12,
        basePrice: 18000,
      });
    expect(eventRes.status).toBe(201);
    const showId = eventRes.body.show.id;
    createdMovieIds.push(eventRes.body.movie.id);
    createdShowIds.push(showId);

    const seatsData = await assertInventoryInvariant(showId, 12);
    const seats = seatsData.seats;

    // User A creates Hold 1 (2 seats) and User B creates Hold 2 (2 seats)
    const holdA = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ showId, seatIds: [seats[0].id, seats[1].id] });
    expect(holdA.status).toBe(201);
    const holdAId = holdA.body.hold.id;

    const holdB = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${userB.token}`)
      .send({ showId, seatIds: [seats[2].id, seats[3].id] });
    expect(holdB.status).toBe(201);
    const holdBId = holdB.body.hold.id;

    // Users can list only their own active holds
    const listHoldsA = await request(app)
      .get("/api/holds")
      .set("Authorization", `Bearer ${userA.token}`);
    expect(listHoldsA.status).toBe(200);
    expect(listHoldsA.body.holds.some((h) => h.id === holdAId)).toBe(true);
    expect(listHoldsA.body.holds.some((h) => h.id === holdBId)).toBe(false);
    expect(listHoldsA.body.holds.every((h) => h.userId === userA.id)).toBe(true);

    // User A cannot view, confirm, or cancel User B's hold
    const viewB = await request(app)
      .get(`/api/holds/${holdBId}`)
      .set("Authorization", `Bearer ${userA.token}`);
    expect(viewB.status).toBe(404);

    const confirmB = await request(app)
      .post("/api/bookings/confirm")
      .set("Authorization", `Bearer ${userA.token}`)
      .set("Idempotency-Key", randomUUID())
      .send({ holdId: holdBId });
    expect(confirmB.status).toBe(404);

    const cancelB = await request(app)
      .delete(`/api/holds/${holdBId}`)
      .set("Authorization", `Bearer ${userA.token}`);
    expect(cancelB.status).toBe(409);

    // Concurrent confirmation retries with SAME Idempotency-Key create strictly ONE booking
    const retryKey = randomUUID();
    const [c1, c2, c3] = await Promise.all([
      request(app)
        .post("/api/bookings/confirm")
        .set("Authorization", `Bearer ${userA.token}`)
        .set("Idempotency-Key", retryKey)
        .send({ holdId: holdAId }),
      request(app)
        .post("/api/bookings/confirm")
        .set("Authorization", `Bearer ${userA.token}`)
        .set("Idempotency-Key", retryKey)
        .send({ holdId: holdAId }),
      request(app)
        .post("/api/bookings/confirm")
        .set("Authorization", `Bearer ${userA.token}`)
        .set("Idempotency-Key", retryKey)
        .send({ holdId: holdAId }),
    ]);

    expect([200, 201]).toContain(c1.status);
    expect([200, 201]).toContain(c2.status);
    expect([200, 201]).toContain(c3.status);
    const createdCount = [c1, c2, c3].filter((r) => r.status === 201).length;
    expect(createdCount).toBe(1);
    expect(c2.body.booking.id).toBe(c1.body.booking.id);
    expect(c3.body.booking.id).toBe(c1.body.booking.id);

    const afterConfirm = await assertInventoryInvariant(showId, 12);
    expect(afterConfirm.booked).toBe(2);
    expect(afterConfirm.held).toBe(2);
    expect(afterConfirm.available).toBe(8);

    // Reusing the same idempotency key with a DIFFERENT holdId is rejected (409)
    const holdA2 = await request(app)
      .post("/api/holds")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ showId, seatIds: [seats[4].id] });
    expect(holdA2.status).toBe(201);

    const mismatchedKeyRes = await request(app)
      .post("/api/bookings/confirm")
      .set("Authorization", `Bearer ${userA.token}`)
      .set("Idempotency-Key", retryKey)
      .send({ holdId: holdA2.body.hold.id });
    expect(mismatchedKeyRes.status).toBe(409);

    // User B cannot cancel User A's booking
    const bookingAId = c1.body.booking.id;
    const stealCancel = await request(app)
      .delete(`/api/bookings/${bookingAId}`)
      .set("Authorization", `Bearer ${userB.token}`);
    expect(stealCancel.status).toBe(409);

    // Users can list only their own bookings
    const listBookingsB = await request(app)
      .get("/api/bookings")
      .set("Authorization", `Bearer ${userB.token}`);
    expect(listBookingsB.status).toBe(200);
    expect(listBookingsB.body.bookings.some((b) => b.id === bookingAId)).toBe(false);

    // Expired hold cannot be confirmed and lazy expiry on GET /shows/:id/seats releases seats
    await pool.query(
      `UPDATE "Hold"
       SET "expiresAt" = clock_timestamp() - INTERVAL '5 seconds'
       WHERE "id" = $1`,
      [holdA2.body.hold.id]
    );
    const confirmExpired = await request(app)
      .post("/api/bookings/confirm")
      .set("Authorization", `Bearer ${userA.token}`)
      .set("Idempotency-Key", randomUUID())
      .send({ holdId: holdA2.body.hold.id });
    expect(confirmExpired.status).toBe(409);

    // Lazy expiry on GET /api/shows/:id/seats releases the expired seat automatically
    const afterLazyExpiry = await assertInventoryInvariant(showId, 12);
    expect(afterLazyExpiry.seats.find((s) => s.id === seats[4].id).status).toBe(
      "AVAILABLE"
    );

    // User A cancels confirmed booking -> seats return to available
    const cancelBookingA = await request(app)
      .delete(`/api/bookings/${bookingAId}`)
      .set("Authorization", `Bearer ${userA.token}`);
    expect(cancelBookingA.status).toBe(200);

    // User B cancels Hold 2 -> seats return to available
    const cancelHoldB = await request(app)
      .delete(`/api/holds/${holdBId}`)
      .set("Authorization", `Bearer ${userB.token}`);
    expect(cancelHoldB.status).toBe(200);

    const finalState = await assertInventoryInvariant(showId, 12);
    expect(finalState.available).toBe(12);
    expect(finalState.held).toBe(0);
    expect(finalState.booked).toBe(0);
  }, 90000);
});
