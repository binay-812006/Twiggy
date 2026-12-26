export const CUISINE_IMAGES: Record<string, string> = {
  Biryani: '/images/biryani.jpg',
  'South Indian': '/images/south-indian.jpg',
  'North Indian': '/images/north-indian.jpg',
  Chinese: '/images/chinese.jpg',
  'Street Food': '/images/street-food.jpg',
  Desserts: '/images/desserts.jpg',
  Healthy: '/images/healthy.jpg',
  Seafood: '/images/seafood.jpg',
};

export const CUISINE_LIST = [
  { name: 'Biryani', image: '/images/biryani.jpg' },
  { name: 'South Indian', image: '/images/south-indian.jpg' },
  { name: 'North Indian', image: '/images/north-indian.jpg' },
  { name: 'Chinese', image: '/images/chinese.jpg' },
  { name: 'Street Food', image: '/images/street-food.jpg' },
  { name: 'Desserts', image: '/images/desserts.jpg' },
  { name: 'Healthy', image: '/images/healthy.jpg' },
  { name: 'Seafood', image: '/images/seafood.jpg' },
];

export const CITY_LOCALITIES: Record<string, string[]> = {
  Bengaluru: ['Indiranagar', 'Koramangala', 'HSR Layout', 'MG Road', 'Whitefield', 'Jayanagar'],
  Mumbai: ['Bandra West', 'Andheri West', 'Lower Parel', 'Powai', 'Colaba', 'Juhu'],
  Delhi: ['Connaught Place', 'Hauz Khas', 'Saket', 'Karol Bagh', 'Rajouri Garden', 'GK 2'],
  Hyderabad: ['Hitec City', 'Jubilee Hills', 'Banjara Hills', 'Gachibowli', 'Madhapur', 'Begumpet'],
  Chennai: ['T. Nagar', 'Adyar', 'Velachery', 'Anna Nagar', 'Nungambakkam', 'Mylapore'],
  Pune: ['Koregaon Park', 'Baner', 'Viman Nagar', 'Kothrud', 'Hinjewadi', 'FC Road'],
};

const OFFER_TEMPLATES = [
  'ITEMS AT ₹129',
  '50% OFF UPTO ₹100',
  'FLAT ₹125 OFF',
  '40% OFF UPTO ₹80',
  '60% OFF UPTO ₹120',
  'FREE DELIVERY',
  '₹75 OFF ABOVE ₹249',
  '20% OFF UPTO ₹50',
];

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function getCuisineImage(cuisine?: string): string {
  if (!cuisine) return '/images/north-indian.jpg';
  const match = Object.keys(CUISINE_IMAGES).find(
    (k) => k.toLowerCase() === cuisine.trim().toLowerCase()
  );
  return match ? CUISINE_IMAGES[match] : '/images/north-indian.jpg';
}

export function getDishImage(dishName: string, fallbackCuisine?: string): string {
  const n = String(dishName || '').toLowerCase();
  if (/biryani|pulao|rice bowl|dum/.test(n)) return '/images/biryani.jpg';
  if (/dosa|idli|vada|uttapam|sambar|pongal|appam|upma/.test(n)) return '/images/south-indian.jpg';
  if (/noodle|hakka|manchurian|fried rice|schezwan|momo|spring roll|chilli|tofu/.test(n)) return '/images/chinese.jpg';
  if (/prawn|fish|crab|squid|coastal|seafood|salmon/.test(n)) return '/images/seafood.jpg';
  if (/chaat|pani puri|samosa|bhel|pakora|vada pav|pav bhaji|kachori|tikki/.test(n)) return '/images/street-food.jpg';
  if (/gulab|kulfi|kheer|rasmalai|brownie|cake|ice cream|halwa|jalebi|lassi|sweet|payasam|laddu|dessert/.test(n))
    return '/images/desserts.jpg';
  if (/salad|quinoa|bowl|smoothie|soup|sprouts|grilled|oats|avocado|khichdi/.test(n)) return '/images/healthy.jpg';
  if (/paneer|dal|naan|roti|paratha|butter|tikka|korma|chole|rajma|curry|masala|kadai|palak/.test(n))
    return '/images/north-indian.jpg';
  return getCuisineImage(fallbackCuisine);
}

export function getOfferBadge(restaurantId: string): string {
  return OFFER_TEMPLATES[hashId(restaurantId) % OFFER_TEMPLATES.length];
}

export function getLocality(restaurantId: string, city: string): string {
  const list = CITY_LOCALITIES[city] || CITY_LOCALITIES.Bengaluru;
  return list[hashId(restaurantId) % list.length];
}

export function getRatingCountLabel(restaurantId: string): string {
  const n = 200 + (hashId(restaurantId) % 4800);
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K+`;
  return `${n}+`;
}

export function getEtaRangeLabel(etaMinutes?: number): string {
  const eta = Math.max(15, Math.round(etaMinutes || 25));
  return `${eta}–${eta + 5} mins`;
}

export function getCostForTwo(priceBand?: number): number {
  const b = priceBand || 2;
  return b === 1 ? 250 : b === 2 ? 400 : b === 3 ? 650 : 950;
}

export function isBestseller(dishId: string, rating?: number): boolean {
  if ((rating || 0) >= 4.4) return true;
  return hashId(dishId) % 5 === 0;
}
