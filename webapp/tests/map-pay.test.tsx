import { cleanup, render, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useMapSalary } from "@/components/map/map-pay";
import { YandexMap } from "@/components/map/yandex-map";
import { LandingYandexMap } from "@/components/landing/landing-yandex-map";
import uz from "../messages/uz.json";
import ru from "../messages/ru.json";
import en from "../messages/en.json";
import { makeJob } from "./fixtures";

const { markers } = vi.hoisted(() => ({
  markers: [] as Record<string, string>[],
}));
vi.mock("@/components/site-config/site-config-provider", () => ({
  useSiteConfig: () => ({ yandexMapsKey: "test" }),
}));
vi.mock("@/lib/yandex-maps-loader", () => ({
  loadYmaps: async () => ({
    Map: class {
      geoObjects = { add: vi.fn(), removeAll: vi.fn() };
      behaviors = { disable: vi.fn() };
      destroy = vi.fn();
      setCenter = vi.fn();
      setBounds = vi.fn();
    },
    Placemark: class {
      events = { add: vi.fn() };
      constructor(_point: unknown, fields: Record<string, string>) {
        markers.push(fields);
      }
    },
    templateLayoutFactory: { createClass: vi.fn() },
  }),
}));
const messages = { uz, ru, en };
const wrapper = (locale: keyof typeof messages) =>
  function Intl({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider
        locale={locale}
        messages={messages[locale]}
        timeZone="UTC"
      >
        {children}
      </NextIntlClientProvider>
    );
  };
afterEach(() => {
  cleanup();
  markers.length = 0;
});
describe("map rates", () => {
  it.each(["uz", "ru", "en"] as const)(
    "shows every supported pay unit in %s",
    (locale) => {
      const { result } = renderHook(useMapSalary, { wrapper: wrapper(locale) });
      for (const [period, unit] of Object.entries(
        messages[locale].explore.map.per,
      )) {
        const salary = result.current(
          makeJob({ salaryMax: 180000, salaryPeriod: period }),
        );
        expect(salary).toBe(`180 000/${unit}`);
      }
      expect(result.current(makeJob())).toBeNull();
      expect(
        result.current(makeJob({ salaryPeriod: "", salaryMin: 180000 })),
      ).toBe("180 000");
    },
  );
  it("supplies daily labels and links to the Yandex bubble and cluster balloon", async () => {
    const job = {
      ...makeJob({ salaryPeriod: "day", salaryMin: 180000 }),
      lat: 41.3,
      lng: 69.2,
    };
    render(
      <YandexMap
        initial={null}
        loc={null}
        locale="uz"
        youAreHere="here"
        jobs={[job]}
        onApi={vi.fn()}
        onPinClick={vi.fn()}
        onError={vi.fn()}
        hoverApi={{
          openByJobId: vi.fn(),
          cancelClose: vi.fn(),
          scheduleClose: vi.fn(),
        }}
      />,
      { wrapper: wrapper("uz") },
    );
    await waitFor(() => expect(markers).toHaveLength(1));
    expect(markers[0].pill).toBe("180 000/kun");
    expect(markers[0].clusterCaption).toContain("180 000/kun");
    expect(markers[0].balloonContentBody).toContain("/uz/jobs/j1?pay=daily");
    expect(markers[0].balloonContentBody).toContain("180 000/kun");
  });
  it("labels ordinary Yandex landing pins with their own units", async () => {
    render(
      <LandingYandexMap
        jobs={[
          makeJob({ city: "Buxoro", salaryMin: 5500000 }),
          makeJob({
            id: "hour",
            city: "Buxoro",
            salaryPeriod: "hour",
            salaryMin: 25000,
          }),
        ]}
        negotiable="negotiable"
        onPinClick={vi.fn()}
        onError={vi.fn()}
        hoverApi={{
          openByJobId: vi.fn(),
          cancelClose: vi.fn(),
          scheduleClose: vi.fn(),
        }}
      />,
      { wrapper: wrapper("uz") },
    );
    await waitFor(() => expect(markers).toHaveLength(2));
    expect(markers.map((row) => row.pill)).toEqual([
      "5,5 mln/oy",
      "25 000/soat",
    ]);
  });
});
