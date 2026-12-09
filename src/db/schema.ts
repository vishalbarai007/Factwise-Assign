import {
  pgTable,
  serial,
  integer,
  varchar,
  text,
  numeric,
  timestamp,
  boolean,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const facilityState = pgTable("facility_state", {
  id: integer("id").primaryKey(), // singleton row id = 1
  currentSimDay: integer("current_sim_day").notNull().default(14),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const patients = pgTable("patients", {
  id: serial("id").primaryKey(),
  mrn: varchar("mrn", { length: 24 }).notNull().unique(),
  fullName: varchar("full_name", { length: 120 }).notNull(),
  age: integer("age").notNull(),
  sex: varchar("sex", { length: 10 }).notNull(),
  roomNumber: integer("room_number"), // null once discharged or deceased
  status: varchar("status", { length: 32 }).notNull().default("ADMITTED"), // ADMITTED | DISCHARGE_APPROVED | DISCHARGED | DECEASED
  admittedDay: integer("admitted_day").notNull(),
  dischargeApprovedDay: integer("discharge_approved_day"),
  outcomeDay: integer("outcome_day"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const rooms = pgTable("rooms", {
  roomNumber: integer("room_number").primaryKey(), // 1..74
  wing: varchar("wing", { length: 16 }).notNull(), // "Ward A" | "Ward B" | "Ward C"
  currentPatientId: integer("current_patient_id").references(() => patients.id, {
    onDelete: "set null",
  }),
});

export const temperatureLogs = pgTable(
  "temperature_logs",
  {
    id: serial("id").primaryKey(),
    patientId: integer("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    simDay: integer("sim_day").notNull(),
    tempF: numeric("temp_f", { precision: 4, scale: 1 }).notNull(),
    nurseName: varchar("nurse_name", { length: 80 }).notNull(),
    notes: text("notes"),
    recordedAt: timestamp("recorded_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("temp_logs_patient_day_idx").on(table.patientId, table.simDay),
  ]
);

export const doctorVisits = pgTable(
  "doctor_visits",
  {
    id: serial("id").primaryKey(),
    patientId: integer("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    simDay: integer("sim_day").notNull(),
    doctorName: varchar("doctor_name", { length: 80 }).notNull(),
    treatmentNotes: text("treatment_notes").notNull(),
    decision: varchar("decision", { length: 32 }).notNull(), // CONTINUE_CARE | APPROVED_DISCHARGE | MARKED_DECEASED
    hadTempBeforeVisit: boolean("had_temp_before_visit").notNull().default(true),
    visitedAt: timestamp("visited_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("doctor_visits_patient_day_idx").on(table.patientId, table.simDay),
  ]
);

export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  simDay: integer("sim_day").notNull(),
  actorRole: varchar("actor_role", { length: 24 }).notNull(), // NURSE | DOCTOR | ADMIN | SYSTEM
  actorName: varchar("actor_name", { length: 80 }).notNull(),
  action: varchar("action", { length: 64 }).notNull(),
  roomNumber: integer("room_number"),
  patientName: varchar("patient_name", { length: 120 }),
  details: text("details").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
