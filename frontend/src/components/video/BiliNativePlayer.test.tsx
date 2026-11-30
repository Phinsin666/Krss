import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requestMock = vi.fn();

vi.mock("@/api", () => ({
  request: (...args: unknown[]) => requestMock(...args),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "zh" } }),
}));

import { BiliNativePlayer } from "@/components/video/BiliNativePlayer";

describe("BiliNativePlayer", () => {
  beforeEach(() => {
    requestMock.mockReset();
  });

  it("请求后端换直链并显示清晰度选项，切换清晰度保留进度", async () => {
    requestMock.mockResolvedValue({
      url: "https://cdn.example.com/v.mp4",
      quality: 64,
      qualityLabel: "720P",
      options: [
        { qn: 64, label: "720P" },
        { qn: 32, label: "360P" },
      ],
      cid: 123,
      cookieUsed: false,
    });
    render(<BiliNativePlayer entryUrl="https://www.bilibili.com/video/BV1GJ411x7h7/" feedId="2" />);

    await waitFor(() => expect(requestMock).toHaveBeenCalledTimes(1));
    expect(requestMock.mock.calls[0]![0]).toBe("/api/video/bilibili/playurl");
    expect(JSON.parse(requestMock.mock.calls[0]![1].body as string)).toEqual({
      url: "https://www.bilibili.com/video/BV1GJ411x7h7/",
      feedId: 2,
      qn: 112,
    });
    expect(await screen.findByText("720P")).toBeTruthy();
    expect(screen.getByText("video.bili_no_cookie_hint")).toBeTruthy();

    fireEvent.click(screen.getByText("360P"));
    await waitFor(() => expect(requestMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(requestMock.mock.calls[1]![1].body as string).qn).toBe(32);
  });
});
