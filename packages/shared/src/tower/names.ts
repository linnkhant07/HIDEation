// Every room's name in Office Tower. Change a name here and it changes on its door signs and in every prompt.
// The short ID on the left is how the rest of the code finds the room, so leave that as it is.
export const ROOM_NAMES = {
  // Floor 1
  admin: 'Admin office',
  staff: 'Staff room',
  meetingA: 'Meeting room A',
  locker1A: 'Locker room 1A',
  female1: 'Female washroom',
  male1: 'Male washroom',
  conference: 'Conference room',
  deputy: 'Deputy office',
  goods: 'Goods store',
  loading: 'Loading bay',
  jail: 'Jail',
  hr: 'HR office',
  interview: 'Interview room',
  security: 'Security office',
  finance: 'Finance office',
  training: 'Training room',
  parcel: 'Parcel room',
  reception: 'Reception',
  mail: 'Mail and print',
  receptionOffice: 'Reception office',
  accounts: 'Accounts',
  locker1B: 'Locker room 1B',
  archive: 'Archive',
} as const;

// What each floor is called on its signs.
export const FLOOR_NAMES = ['Reception', 'General offices', 'Executive floor', 'Technology', 'Creative floor'] as const;
