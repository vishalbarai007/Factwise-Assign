import { getWingForRoom, type DoctorDecision, type PatientStatus } from "./clinical";

export interface SeedPatient {
  mrn: string;
  fullName: string;
  age: number;
  sex: "M" | "F";
  roomNumber: number | null;
  status: PatientStatus;
  admittedDay: number;
  dischargeApprovedDay: number | null;
  outcomeDay: number | null;
  temps: Array<{
    simDay: number;
    tempF: number;
    nurseName: string;
    minutesOffset: number; // minutes after 07:30 AM for realistic timestamps
    notes?: string;
  }>;
  visits: Array<{
    simDay: number;
    doctorName: string;
    treatmentNotes: string;
    decision: DoctorDecision;
    hadTempBeforeVisit: boolean;
    minutesOffset: number;
  }>;
}

const FIRST_NAMES = [
  "Aarav", "Priya", "Rohan", "Ananya", "Vikram", "Meera", "Karthik", "Divya",
  "Siddharth", "Neha", "Arjun", "Kavya", "Rahul", "Sneha", "Nikhil", "Pooja",
  "Aditya", "Riya", "Manish", "Shreya", "Deepak", "Nandini", "Suresh", "Lakshmi",
  "Pranav", "Ishita", "Varun", "Tanvi", "Harish", "Swati", "Gaurav", "Aditi",
  "Rakesh", "Pallavi", "Kunal", "Bhavna", "Ashwin", "Radhika", "Mohit", "Asha",
  "Sandeep", "Geeta", "Tarun", "Sunita", "Naveen", "Rekha", "Yogesh", "Madhuri",
  "Akash", "Shalini", "Pankaj", "Komal", "Dev", "Sonal", "Hemant", "Preeti",
  "Rishi", "Anjali", "Sameer", "Chitra", "Mayank", "Deepika", "Sachin", "Jaya",
  "Alok", "Nisha", "Kiran", "Vandana", "Chetan", "Usha", "Rajesh", "Seema",
  "Amit", "Kalyani", "Elena", "Marcus", "Hannah", "David", "Sofia", "Daniel",
  "Clara", "Thomas", "Grace", "Samuel", "Maya", "Lucas", "Nora", "Owen",
  "Zara", "Liam", "Aria", "Noah", "Chloe", "Ethan", "Leah",
];

const LAST_NAMES = [
  "Sharma", "Patel", "Nair", "Iyer", "Reddy", "Kulkarni", "Mehta", "Desai",
  "Verma", "Joshi", "Rao", "Gupta", "Menon", "Bhat", "Kapoor", "Malhotra",
  "Pillai", "Chatterjee", "Banerjee", "Das", "Singh", "Chauhan", "Tiwari", "Mishra",
  "Agarwal", "Bansal", "Chopra", "Khanna", "Saxena", "Trivedi", "Kamble", "Shetty",
  "Hegde", "Jain", "Mittal", "Sinha", "Pandey", "Dubey", "Yadav", "Thakur",
  "Gokhale", "Phadke", "Sawant", "More", "Kadam", "Salunkhe", "Bhosale", "Pawar",
];

const NURSES = [
  "Nurse R. Kapoor",
  "Nurse S. Fernandes",
  "Nurse M. Thomas",
  "Nurse A. Deshmukh",
];

const DOCTORS = [
  "Dr. A. Sen (Attending)",
  "Dr. P. Narayanan",
  "Dr. V. Krishnan",
];

export const INITIAL_SIM_DAY = 14;

function deterministicTemp(seed: number, min: number, max: number): number {
  const frac = Math.abs(Math.sin(seed * 9301 + 49297)) % 1;
  const raw = min + frac * (max - min);
  return Math.round(raw * 10) / 10;
}

export function buildSeedDataset(): {
  simDay: number;
  patients: SeedPatient[];
  rooms: Array<{ roomNumber: number; wing: string }>;
} {
  const patients: SeedPatient[] = [];
  const rooms = Array.from({ length: 74 }, (_, i) => ({
    roomNumber: i + 1,
    wing: getWingForRoom(i + 1),
  }));

  let mrnCounter = 1001;

  // 1) Historical Discharged patients (18 cured)
  for (let i = 0; i < 18; i++) {
    const admittedDay = Math.max(1, 2 + (i % 5));
    const outcomeDay = admittedDay + 5 + (i % 3);
    const fullName = `${FIRST_NAMES[(74 + i) % FIRST_NAMES.length]} ${
      LAST_NAMES[(30 + i) % LAST_NAMES.length]
    }`;
    patients.push({
      mrn: `QW-${mrnCounter++}`,
      fullName,
      age: 26 + ((i * 7) % 44),
      sex: i % 2 === 0 ? "M" : "F",
      roomNumber: null,
      status: "DISCHARGED",
      admittedDay,
      dischargeApprovedDay: outcomeDay,
      outcomeDay,
      temps: [
        { simDay: outcomeDay - 3, tempF: 100.2, nurseName: NURSES[i % 4], minutesOffset: 45 },
        { simDay: outcomeDay - 2, tempF: 98.6, nurseName: NURSES[i % 4], minutesOffset: 50 },
        { simDay: outcomeDay - 1, tempF: 98.4, nurseName: NURSES[i % 4], minutesOffset: 55 },
        { simDay: outcomeDay, tempF: 98.2, nurseName: NURSES[i % 4], minutesOffset: 40 },
      ],
      visits: [
        {
          simDay: outcomeDay,
          doctorName: DOCTORS[i % 3],
          treatmentNotes: "Completed 3 consecutive fever-free days. Cleared for discharge.",
          decision: "APPROVED_DISCHARGE",
          hadTempBeforeVisit: true,
          minutesOffset: 180,
        },
      ],
    });
  }

  // 2) Historical Deceased patients (3 deceased -> 3/21 = 14.3% mortality, safely below 15%)
  const deceasedProfiles = [
    { name: "Harish Kulkarni", age: 71, sex: "M" as const, admittedDay: 2, outcomeDay: 7 },
    { name: "Savita Deshpande", age: 68, sex: "F" as const, admittedDay: 4, outcomeDay: 10 },
    { name: "Mohanlal Verma", age: 74, sex: "M" as const, admittedDay: 6, outcomeDay: 12 },
  ];
  for (let i = 0; i < deceasedProfiles.length; i++) {
    const p = deceasedProfiles[i];
    patients.push({
      mrn: `QW-${mrnCounter++}`,
      fullName: p.name,
      age: p.age,
      sex: p.sex,
      roomNumber: null,
      status: "DECEASED",
      admittedDay: p.admittedDay,
      dischargeApprovedDay: null,
      outcomeDay: p.outcomeDay,
      temps: [
        { simDay: p.outcomeDay - 2, tempF: 102.4, nurseName: NURSES[i % 4], minutesOffset: 30 },
        { simDay: p.outcomeDay - 1, tempF: 103.1, nurseName: NURSES[i % 4], minutesOffset: 35 },
        { simDay: p.outcomeDay, tempF: 103.6, nurseName: NURSES[i % 4], minutesOffset: 25 },
      ],
      visits: [
        {
          simDay: p.outcomeDay,
          doctorName: DOCTORS[0],
          treatmentNotes: "Refractory hyperpyrexia and acute respiratory decompensation despite escalation.",
          decision: "MARKED_DECEASED",
          hadTempBeforeVisit: true,
          minutesOffset: 120,
        },
      ],
    });
  }

  // 3) 74 Active Admitted Patients occupying Rooms 1..74 on Day 14
  for (let room = 1; room <= 74; room++) {
    const fullName = `${FIRST_NAMES[(room - 1) % FIRST_NAMES.length]} ${
      LAST_NAMES[(room * 3) % LAST_NAMES.length]
    }`;
    const age = 22 + ((room * 11) % 55);
    const sex: "M" | "F" = room % 2 === 0 ? "F" : "M";
    const nurse = NURSES[room % NURSES.length];
    const doctor = DOCTORS[room % DOCTORS.length];
    const admittedDay = Math.max(4, INITIAL_SIM_DAY - (4 + (room % 6)));

    const temps: SeedPatient["temps"] = [];
    const visits: SeedPatient["visits"] = [];
    let status: PatientStatus = "ADMITTED";
    let dischargeApprovedDay: number | null = null;

    if (room <= 2) {
      // Cohort A (Rooms 1-2): Doctor Approved Discharge -> Ready for Admin Complete Discharge
      status = "DISCHARGE_APPROVED";
      dischargeApprovedDay = INITIAL_SIM_DAY;
      temps.push(
        { simDay: 11, tempF: 100.4, nurseName: nurse, minutesOffset: 40 },
        { simDay: 12, tempF: 98.6, nurseName: nurse, minutesOffset: 45 },
        { simDay: 13, tempF: 98.4, nurseName: nurse, minutesOffset: 50 },
        { simDay: 14, tempF: 98.2, nurseName: nurse, minutesOffset: 38, notes: "Afebrile, stable vitals." }
      );
      visits.push(
        {
          simDay: 13,
          doctorName: doctor,
          treatmentNotes: "Day 2 afebrile. Continue oral hydration; reassess tomorrow for discharge.",
          decision: "CONTINUE_CARE",
          hadTempBeforeVisit: true,
          minutesOffset: 170,
        },
        {
          simDay: 14,
          doctorName: doctor,
          treatmentNotes: "3 full consecutive fever-free days confirmed. Approved for Admin discharge.",
          decision: "APPROVED_DISCHARGE",
          hadTempBeforeVisit: true,
          minutesOffset: 155,
        }
      );
    } else if (room <= 6) {
      // Cohort B (Rooms 3-6): Ready for Doctor AND hit 3/3 Fever-Free Days today!
      temps.push(
        { simDay: 11, tempF: 100.1, nurseName: nurse, minutesOffset: 42 },
        { simDay: 12, tempF: 98.7, nurseName: nurse, minutesOffset: 48 },
        { simDay: 13, tempF: 98.5, nurseName: nurse, minutesOffset: 44 },
        {
          simDay: 14,
          tempF: deterministicTemp(room, 97.9, 98.6),
          nurseName: nurse,
          minutesOffset: 55 + room * 4,
          notes: "Third consecutive normal reading.",
        }
      );
      visits.push({
        simDay: 13,
        doctorName: doctor,
        treatmentNotes: "Fever resolved for 2 days. If Day 14 reading stays <99.5°F, clear for discharge.",
        decision: "CONTINUE_CARE",
        hadTempBeforeVisit: true,
        minutesOffset: 185,
      });
    } else if (room <= 11) {
      // Cohort C (Rooms 7-11): Needs Temp today AND sitting at 2/3 Fever-Free Days!
      // Logging a normal temp today immediately flips them to 3/3 Eligible for Discharge!
      temps.push(
        { simDay: 11, tempF: 100.6, nurseName: nurse, minutesOffset: 50 },
        { simDay: 12, tempF: 98.8, nurseName: nurse, minutesOffset: 52 },
        { simDay: 13, tempF: 98.4, nurseName: nurse, minutesOffset: 47 }
      );
      visits.push({
        simDay: 13,
        doctorName: doctor,
        treatmentNotes: "Trending afebrile (2/3 days). Awaiting Day 14 nurse temp for discharge eligibility.",
        decision: "CONTINUE_CARE",
        hadTempBeforeVisit: true,
        minutesOffset: 200,
      });
    } else if (room <= 28) {
      // Cohort D (Rooms 12-28): Needs Temp today (mix of 1/3 fever-free & febrile)
      const isRecovering = room <= 18;
      temps.push(
        { simDay: 11, tempF: deterministicTemp(room + 1, 100.2, 102.4), nurseName: nurse, minutesOffset: 55 },
        { simDay: 12, tempF: deterministicTemp(room + 2, 99.8, 101.8), nurseName: nurse, minutesOffset: 60 },
        {
          simDay: 13,
          tempF: isRecovering
            ? deterministicTemp(room + 3, 98.1, 99.0)
            : deterministicTemp(room + 3, 99.8, 102.1),
          nurseName: nurse,
          minutesOffset: 65,
        }
      );
      visits.push({
        simDay: 13,
        doctorName: doctor,
        treatmentNotes: isRecovering
          ? "First afebrile day. Continue antipyretic protocol as needed and monitor."
          : "Persistent fever. Adjusted supportive IV fluids and antipyretics.",
        decision: "CONTINUE_CARE",
        hadTempBeforeVisit: true,
        minutesOffset: 210,
      });
    } else if (room <= 48) {
      // Cohort E (Rooms 29-48): Ready for Doctor (today's temp logged, unvisited today)
      // Include critical/high fevers on Rooms 29-31 for clinical urgency demonstration
      const isCritical = room === 29 || room === 30;
      const hasFever = room <= 40;
      const todayTemp = isCritical
        ? room === 29
          ? 103.2
          : 102.8
        : hasFever
        ? deterministicTemp(room + 10, 99.7, 101.9)
        : deterministicTemp(room + 10, 98.0, 99.1);

      temps.push(
        { simDay: 12, tempF: deterministicTemp(room + 4, 99.9, 102.3), nurseName: nurse, minutesOffset: 45 },
        {
          simDay: 13,
          tempF: hasFever
            ? deterministicTemp(room + 5, 100.1, 102.5)
            : deterministicTemp(room + 5, 98.2, 99.0),
          nurseName: nurse,
          minutesOffset: 50,
        },
        {
          simDay: 14,
          tempF: todayTemp,
          nurseName: nurse,
          minutesOffset: 60 + (room % 12) * 5,
          notes: isCritical
            ? "High fever spike; cold compress applied, flagged for urgent physician review."
            : undefined,
        }
      );
      visits.push({
        simDay: 13,
        doctorName: doctor,
        treatmentNotes: hasFever
          ? "Febrile course continuing. Maintain antipyretic schedule and close hydration tracking."
          : "Fever subsiding. Monitor for consecutive afebrile readings.",
        decision: "CONTINUE_CARE",
        hadTempBeforeVisit: true,
        minutesOffset: 195,
      });
    } else {
      // Cohort F (Rooms 49-74): Visited Today (both Nurse temp & Doctor visit done on Day 14)
      const hasFeverToday = room <= 58;
      const twoDaysFree = room >= 68; // 2/3 fever-free today (Days 13 & 14) -> hit +1 Day to test Day 15!
      temps.push(
        {
          simDay: 12,
          tempF: deterministicTemp(room + 6, 99.8, 101.6),
          nurseName: nurse,
          minutesOffset: 40,
        },
        {
          simDay: 13,
          tempF: twoDaysFree
            ? deterministicTemp(room + 7, 98.1, 98.9)
            : deterministicTemp(room + 7, 99.7, 101.4),
          nurseName: nurse,
          minutesOffset: 45,
        },
        {
          simDay: 14,
          tempF: hasFeverToday
            ? deterministicTemp(room + 8, 99.6, 101.5)
            : deterministicTemp(room + 8, 97.9, 98.8),
          nurseName: nurse,
          minutesOffset: 50 + (room % 10) * 4,
        }
      );
      visits.push(
        {
          simDay: 13,
          doctorName: doctor,
          treatmentNotes: "Routine ward round completed; supportive care ongoing.",
          decision: "CONTINUE_CARE",
          hadTempBeforeVisit: true,
          minutesOffset: 180,
        },
        {
          simDay: 14,
          doctorName: doctor,
          treatmentNotes: hasFeverToday
            ? "Continued febrile response. Antipyretics and fluids adjusted."
            : twoDaysFree
            ? "Day 2 afebrile confirmed. Eligible tomorrow if Day 15 temp remains <99.5°F."
            : "Day 1 afebrile. Maintain standard quarantine protocol.",
          decision: "CONTINUE_CARE",
          hadTempBeforeVisit: true,
          minutesOffset: 190 + (room % 8) * 6,
        }
      );
    }

    patients.push({
      mrn: `QW-${mrnCounter++}`,
      fullName,
      age,
      sex,
      roomNumber: room,
      status,
      admittedDay,
      dischargeApprovedDay,
      outcomeDay: null,
      temps,
      visits,
    });
  }

  return {
    simDay: INITIAL_SIM_DAY,
    patients,
    rooms,
  };
}
