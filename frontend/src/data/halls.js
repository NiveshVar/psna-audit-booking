import { getHallAdminProfile } from './mockData'

export const AUDITORIUM_CONTROLLERS = {
  'srl-auditorium': {
    id: 'controller_srl',
    name: 'Ganesh',
    phone: '98765 43210',
    role: 'Auditorium Controller / Technician',
    email: 'ganesh.technician@college.edu',
    auditoriumId: 'srl-auditorium',
    auditoriumName: 'SRL Auditorium',
  },
  'civil-mech-auditorium': {
    id: 'controller_civil_mech',
    name: 'Kumar',
    phone: '98765 12340',
    role: 'Auditorium Controller / Technician',
    email: 'kumar.technician@college.edu',
    auditoriumId: 'civil-mech-auditorium',
    auditoriumName: 'Civil Mech Auditorium',
  },
  'shanon-hall': {
    id: 'controller_shanon',
    name: 'Praveen',
    phone: '98765 67890',
    role: 'Auditorium Controller / Technician',
    email: 'praveen.technician@college.edu',
    auditoriumId: 'shanon-hall',
    auditoriumName: 'Shanon Hall',
  },
}

export const HALLS = [
  {
    id: 'srl-auditorium',
    name: 'SRL Auditorium',
    location: 'Academic Block B',
    seats: 320,
    image: '/srl.jpg',
    tags: ['Projector', 'Air conditioned', 'Recording', 'Dolby Audio'],
    controller: AUDITORIUM_CONTROLLERS['srl-auditorium'],
  },
  {
    id: 'civil-mech-auditorium',
    name: 'Civil Mech Auditorium',
    location: 'Main Block',
    seats: 1200,
    image: '/civil.jpg',
    tags: ['Stage lighting', 'Green rooms', 'Live stream', 'Balcony Seating'],
    controller: AUDITORIUM_CONTROLLERS['civil-mech-auditorium'],
  },
  {
    id: 'shanon-hall',
    name: 'Shanon Hall',
    location: 'North Campus',
    seats: 800,
    image: '/shanon.jpg',
    tags: ['Open air acoustics', 'Sound system', 'Stage & Spotlight', 'Evening events'],
    controller: AUDITORIUM_CONTROLLERS['shanon-hall'],
  },
]

export const HALL_GALLERY = HALLS.map((hall) => hall.image)

export const SESSIONS = [
  {
    id: 'FN',
    label: 'FN',
    name: 'Forenoon',
    time: '09:00 – 13:00',
    startTime: '09:00 AM',
    endTime: '01:00 PM',
  },
  {
    id: 'AN',
    label: 'AN',
    name: 'Afternoon',
    time: '14:00 – 17:30',
    startTime: '02:00 PM',
    endTime: '05:30 PM',
  },
  {
    id: 'FULL_DAY',
    label: 'Full Day',
    name: 'Full Day',
    time: '09:00 – 17:30',
    startTime: '09:00 AM',
    endTime: '05:30 PM',
  },
]

export function getSessionTimes(periodId) {
  const session = SESSIONS.find((s) => s.id === periodId)
  if (session) {
    return {
      startTime: session.startTime,
      endTime: session.endTime,
      time: `${session.startTime} – ${session.endTime}`,
      name: session.name,
    }
  }
  if (periodId === 'FULL_DAY' || periodId === 'FD') {
    return {
      startTime: '09:00 AM',
      endTime: '05:30 PM',
      time: '09:00 AM – 05:30 PM',
      name: 'Full Day',
    }
  }
  return {
    startTime: '09:00 AM',
    endTime: '01:00 PM',
    time: '09:00 AM – 01:00 PM',
    name: 'Forenoon',
  }
}

export function getControllerForAuditorium(auditoriumIdOrName) {
  if (!auditoriumIdOrName) return HALLS[0].controller
  const str = String(auditoriumIdOrName).toLowerCase().trim()

  if (str.includes('srl') || str === 'srl-auditorium') {
    return HALLS[0].controller
  }
  if (
    str.includes('civil') ||
    str.includes('mech') ||
    str === 'civil-mech-auditorium'
  ) {
    return HALLS[1].controller
  }
  if (str.includes('shanon') || str === 'shanon-hall') {
    return HALLS[2].controller
  }

  const found = HALLS.find(
    (h) => h.id.toLowerCase() === str || h.name.toLowerCase() === str
  )
  return found?.controller || HALLS[0].controller
}

function matchFallbackHall(dbAud) {
  const name = (dbAud?.name || '').toLowerCase()
  if (name.includes('srl') || dbAud?.id === 1) return HALLS[0]
  if (name.includes('civil') || name.includes('mech') || dbAud?.id === 2) return HALLS[1]
  if (name.includes('shanon') || dbAud?.id === 3) return HALLS[2]
  return HALLS.find(
    (h) => h.id === String(dbAud?.id) || h.name.toLowerCase() === name || h.dbId === dbAud?.id
  ) || null
}

export function mergeAuditoriumsWithHalls(dbAuditoriums) {
  if (!Array.isArray(dbAuditoriums) || dbAuditoriums.length === 0) {
    return HALLS
  }
  const active = dbAuditoriums.filter((a) => a && a.is_active !== false)
  if (active.length === 0) return HALLS

  return active.map((dbAud) => {
    const fallback = matchFallbackHall(dbAud)
    const slug =
      fallback?.id ||
      (dbAud.name || `auditorium-${dbAud.id}`).toLowerCase().replace(/[^a-z0-9]+/g, '-')

    const facilities =
      Array.isArray(dbAud.facilities) && dbAud.facilities.length > 0
        ? dbAud.facilities
        : fallback?.tags || ['Air Conditioned', 'Sound System']

    const baseController = fallback?.controller || {
      id: `controller_${slug}`,
      name: 'Staff In-Charge',
      phone: '98765 00000',
      role: 'Auditorium Controller / Technician',
      email: 'auditorium@psnacet.edu.in',
      auditoriumId: slug,
      auditoriumName: dbAud.name || fallback?.name,
    }

    return {
      id: slug,
      dbId: dbAud.id,
      name: dbAud.name || fallback?.name || 'Auditorium',
      location: String(dbAud.location || fallback?.location || 'College Campus').trim(),
      seats: Number(dbAud.capacity) || fallback?.seats || 500,
      image: dbAud.image_url || fallback?.image || '/srl.jpg',
      image_url: dbAud.image_url || fallback?.image || '/srl.jpg',
      tags: facilities,
      controller: {
        ...baseController,
        name: dbAud.admin_name || baseController.name,
        email: dbAud.admin_email || baseController.email,
        auditoriumName: dbAud.name || baseController.auditoriumName,
      },
    }
  })
}

export function syncAuditoriumsFromDb(dbAuditoriums) {
  if (!Array.isArray(dbAuditoriums) || dbAuditoriums.length === 0) return
  dbAuditoriums.forEach((dbAud) => {
    const target = matchFallbackHall(dbAud)
    if (target) {
      if (dbAud.name) target.name = dbAud.name
      if (dbAud.image_url) {
        target.image = dbAud.image_url
        target.image_url = dbAud.image_url
      }
      if (dbAud.capacity) target.seats = Number(dbAud.capacity)
      if (dbAud.location) target.location = String(dbAud.location).trim()
      if (Array.isArray(dbAud.facilities) && dbAud.facilities.length > 0) {
        target.tags = dbAud.facilities
      }
      target.dbId = dbAud.id
    } else {
      const slug = (dbAud.name || `auditorium-${dbAud.id}`).toLowerCase().replace(/[^a-z0-9]+/g, '-')
      HALLS.push({
        id: slug,
        dbId: dbAud.id,
        name: dbAud.name,
        location: String(dbAud.location || 'College Campus').trim(),
        seats: Number(dbAud.capacity) || 500,
        image: dbAud.image_url || '/srl.jpg',
        image_url: dbAud.image_url || '/srl.jpg',
        tags: Array.isArray(dbAud.facilities) ? dbAud.facilities : ['Air conditioned', 'Sound system'],
        controller: {
          id: `controller_${slug}`,
          name: dbAud.admin_name || 'Staff In-Charge',
          phone: '98765 00000',
          role: 'Auditorium Controller / Technician',
          email: dbAud.admin_email || 'auditorium@psnacet.edu.in',
          auditoriumId: slug,
          auditoriumName: dbAud.name,
        },
      })
    }
  })
}

export function getAuditoriumImage(auditoriumIdOrName) {
  if (!auditoriumIdOrName) return HALLS[0].image
  const str = String(auditoriumIdOrName).toLowerCase().trim()
  if (str.includes('srl') || str === 'srl-auditorium' || str === '1') return HALLS[0].image
  if (str.includes('civil') || str.includes('mech') || str === 'civil-mech-auditorium' || str === '2') return HALLS[1].image
  if (str.includes('shanon') || str === 'shanon-hall' || str === '3') return HALLS[2].image
  const found = HALLS.find((h) => h.id.toLowerCase() === str || h.name.toLowerCase() === str)
  return found?.image || HALLS[0].image
}

export function getHallAdminForAuditorium(auditoriumIdOrName) {
  if (!auditoriumIdOrName) return getHallAdminProfile('srl-auditorium')
  return getHallAdminProfile(auditoriumIdOrName)
}



