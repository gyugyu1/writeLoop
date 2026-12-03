import { render } from "@testing-library/react-native";
import { Animated, Text } from "react-native";
import ShopBounce from "@/components/lobby3d/shop-bounce";

afterEach(() => jest.restoreAllMocks());

it("담기·착용 시 한 번 시작하고, 동작 줄이기를 켜면 중단한 뒤 완료 처리를 한 번만 한다", async () => {
  const stop = jest.fn();
  const start = jest.fn();
  const timing = jest.spyOn(Animated, "timing").mockReturnValue({ start, stop, reset: jest.fn() });
  const complete = jest.fn();
  const chip = (event: number | null, reduceMotion: boolean) => (
    <ShopBounce event={event} reduceMotion={reduceMotion} onComplete={complete}><Text>장바구니</Text></ShopBounce>
  );
  const view = await render(chip(null, false));
  expect(timing).not.toHaveBeenCalled();
  await view.rerender(chip(1, false));
  expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ useNativeDriver: true }));
  expect(start).toHaveBeenCalledTimes(1);
  await view.rerender(chip(1, true));
  expect(stop).toHaveBeenCalledTimes(1);
  expect(complete).toHaveBeenCalledTimes(1);
  await view.rerender(chip(1, false));
  expect(start).toHaveBeenCalledTimes(1);
  await view.rerender(chip(2, true));
  expect(complete).toHaveBeenCalledTimes(2);
  await view.rerender(chip(3, false));
  await view.unmount();
  expect(stop).toHaveBeenCalledTimes(2);
  expect(complete).toHaveBeenCalledTimes(2);
});
