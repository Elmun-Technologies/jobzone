/**
 * Every way a vacancy may write a town, for a filter on `job_feed.city`: the
 * mobile post form stores the English name, the website and the imported
 * adverts the Uzbek one, sometimes with "shahri" after it.
 * Mobile twin: `cityNames` in `lib/shared/options/option_lists.dart`.
 */
const TOWNS = [
  ["Tashkent", "Toshkent", "Toshkent shahri"],
  ["Samarkand", "Samarqand", "Samarqand shahri"],
  ["Bukhara", "Buxoro", "Buxoro shahri"],
  ["Andijan", "Andijon", "Andijon shahri"],
  ["Namangan", "Namangan shahri"],
  ["Fergana", "Farg'ona", "Fargʻona", "Farg‘ona"],
  ["Nukus", "Nukus shahri"],
];

export function cityNames(city: string): string[] {
  return TOWNS.find((names) => names.includes(city)) ?? [city];
}
