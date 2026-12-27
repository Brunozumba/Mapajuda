import { HelpRequest, Organization, FoodSurplus, Volunteer, DistributionPoint } from '../types';

export function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export interface MatchSuggestion {
  request: HelpRequest;
  nearbyOrgs: { org: Organization; distanceKm: number; matchScore: number }[];
  nearbySurplus: { surplus: FoodSurplus; distanceKm: number; matchScore: number }[];
  nearbyVolunteers: { volunteer: Volunteer; distanceKm: number }[];
  nearbyDistributionPoints: { point: DistributionPoint; distanceKm: number }[];
  overallMatchFound: boolean;
}

export function findMatchesForRequest(
  request: HelpRequest,
  organizations: Organization[],
  surpluses: FoodSurplus[],
  volunteers: Volunteer[],
  distributionPoints: DistributionPoint[],
  maxRadiusKm = 15
): MatchSuggestion {
  // 1. Match Organizations
  const nearbyOrgs = organizations
    .map((org) => {
      const distanceKm = calculateDistanceKm(request.lat, request.lng, org.lat, org.lng);
      // Score calculation:
      let score = Math.max(10, 100 - distanceKm * 4);
      if (org.verificationStatus === 'verified') score += 15;
      if (request.urgency === 'urgent') score += 10;
      return { org, distanceKm, matchScore: Math.min(100, Math.round(score)) };
    })
    .filter((item) => item.distanceKm <= maxRadiusKm)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 3);

  // 2. Match Surplus Items
  const nearbySurplus = surpluses
    .filter((s) => s.status === 'available')
    .map((surplus) => {
      const distanceKm = calculateDistanceKm(request.lat, request.lng, surplus.lat, surplus.lng);
      let score = Math.max(10, 95 - distanceKm * 3);
      // Check category match
      const matchingCategory = request.needs.some(
        (need) =>
          surplus.category.toLowerCase().includes(need.toLowerCase()) ||
          surplus.title.toLowerCase().includes(need.toLowerCase()) ||
          need.toLowerCase().includes('cabaz')
      );
      if (matchingCategory) score += 25;
      return { surplus, distanceKm, matchScore: Math.min(100, Math.round(score)) };
    })
    .filter((item) => item.distanceKm <= maxRadiusKm * 1.5)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 3);

  // 3. Match Active Volunteers
  const nearbyVolunteers = volunteers
    .filter((v) => v.activeStatus)
    .map((volunteer) => {
      const distanceKm = calculateDistanceKm(request.lat, request.lng, volunteer.lat, volunteer.lng);
      return { volunteer, distanceKm };
    })
    .filter((item) => item.distanceKm <= (item.volunteer.radiusKm || 10))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 3);

  // 4. Nearby Distribution Points
  const nearbyDistributionPoints = distributionPoints
    .map((point) => {
      const distanceKm = calculateDistanceKm(request.lat, request.lng, point.lat, point.lng);
      return { point, distanceKm };
    })
    .filter((item) => item.distanceKm <= maxRadiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 3);

  const overallMatchFound =
    nearbyOrgs.length > 0 ||
    nearbySurplus.length > 0 ||
    nearbyVolunteers.length > 0 ||
    nearbyDistributionPoints.length > 0;

  return {
    request,
    nearbyOrgs,
    nearbySurplus,
    nearbyVolunteers,
    nearbyDistributionPoints,
    overallMatchFound,
  };
}
