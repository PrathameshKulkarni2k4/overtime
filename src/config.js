export const CONFIG = {
  cell: 2,
  player: {
    radius: 0.3,
    eyeHeight: 1.6,
    crouchEyeHeight: 1.0,
    walkSpeed: 3.2,
    crouchSpeed: 1.4,
    sprintSpeed: 5.4,
    mouseSensitivity: 0.0022,
    pitchLimit: 1.2,
  },
  noise: {
    walk: 6,
    crouch: 1.2,
    sprint: 12,
    decayPerSecond: 14,
  },
  manager: {
    patrolSpeed: 1.5,
    investigateSpeed: 2.2,
    chaseSpeed: 2.8,
    catchDistance: 1.1,
    alertDistance: 6,
  },
  clock: {
    startMinutes: 20 * 60 + 14,
    endMinutes: 24 * 60 + 9 * 60,
    minutesPerSecond: 0.4,
  },
};
