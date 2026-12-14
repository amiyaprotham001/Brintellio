import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Avatar, AvatarFallback } from "./avatar";
import { Badge } from "./badge";
import { Button } from "./button";
import { Card, CardDescription, CardHeader, CardTitle } from "./card";
import { Checkbox } from "./checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "./drawer";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { Input } from "./input";
import { NativeSelect, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";
import { Separator } from "./separator";
import { Skeleton } from "./skeleton";
import { Switch } from "./switch";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "./table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";
import { Textarea } from "./textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

afterEach(cleanup);

describe("shared interactive controls", () => {
  it("toggles checkbox and switch with the keyboard", async () => {
    const user = userEvent.setup();
    render(<><Checkbox aria-label="Save item" /><Switch aria-label="Enable updates" /><Button>Save item</Button></>);
    const checkbox = screen.getByRole("checkbox", { name: "Save item" });
    const toggle = screen.getByRole("switch", { name: "Enable updates" });

    await user.tab();
    expect(document.activeElement).toBe(checkbox);
    await user.keyboard(" ");
    expect(checkbox.getAttribute("aria-checked")).toBe("true");
    await user.tab();
    expect(document.activeElement).toBe(toggle);
    await user.keyboard(" ");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(checkbox.className).toContain("focus-visible:ring-ring");
    expect(toggle.className).toContain("focus-visible:ring-ring");
    expect(checkbox.className).toContain("size-6");
    expect(screen.getByRole("button", { name: "Save item" }).className).toContain("active:scale-[0.985]");
    expect(toggle.className).toContain("h-6 w-10");
    expect(toggle.querySelector("span")?.className).toContain("data-[state=checked]:translate-x-5");
  });

  it("renders an indeterminate checkbox and its mixed state", () => {
    render(<Checkbox aria-label="Select all" checked="indeterminate" />);
    const checkbox = screen.getByRole("checkbox", { name: "Select all" });
    expect(checkbox.getAttribute("aria-checked")).toBe("mixed");
    expect(checkbox.querySelector("svg.hidden")).not.toBeNull();
  });

  it("exposes invalid and pressed states without relying on color alone", () => {
    render(<>
      <Checkbox aria-label="Required consent" aria-invalid="true" checked />
      <Switch aria-label="Required setting" aria-invalid="true" checked />
      <Button aria-pressed="true">Selected view</Button>
    </>);
    const checkbox = screen.getByRole("checkbox", { name: "Required consent" });
    const toggle = screen.getByRole("switch", { name: "Required setting" });
    for (const control of [checkbox, toggle]) {
      expect(control.getAttribute("aria-invalid")).toBe("true");
      expect(control.getAttribute("aria-checked")).toBe("true");
      expect(control.className).toContain("aria-[invalid=true]:border-destructive");
      expect(control.className).toContain("aria-[invalid=true]:focus-visible:ring-destructive");
    }
    expect(screen.getByRole("button", { name: "Selected view", pressed: true }).className).toContain("aria-[pressed=true]:ring-inset");
  });

  it("keeps disabled controls out of keyboard navigation and uses disabled tokens", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onCheckedChange = vi.fn();
    render(<>
      <Button disabled onClick={onClick}>Unavailable</Button>
      <Input aria-label="Disabled input" disabled />
      <Textarea aria-label="Disabled textarea" disabled />
      <Checkbox aria-label="Disabled checkbox" disabled onCheckedChange={onCheckedChange} />
      <Switch aria-label="Disabled switch" disabled onCheckedChange={onCheckedChange} />
      <Button>Available</Button>
    </>);

    for (const name of ["Unavailable", "Disabled input", "Disabled textarea", "Disabled checkbox", "Disabled switch"]) {
      const control = screen.queryByLabelText(name) ?? screen.getByText(name);
      expect(control.hasAttribute("disabled")).toBe(true);
      expect(control.className).toContain("disabled:bg-disabled");
    }
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Available" }));
    await user.click(screen.getByRole("checkbox", { name: "Disabled checkbox" }));
    await user.click(screen.getByRole("switch", { name: "Disabled switch" }));
    expect(onClick).not.toHaveBeenCalled();
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("applies explicit control and button sizes", () => {
    render(<>
      <Input aria-label="Compact" controlSize="sm" />
      <Select><SelectTrigger aria-label="Large" controlSize="lg"><SelectValue placeholder="Choose" /></SelectTrigger></Select>
      <Button size="lg">Large button</Button>
      <Button size="icon" aria-label="Icon action"><span aria-hidden="true">+</span></Button>
    </>);
    expect(screen.getByRole("textbox", { name: "Compact" }).className).toContain("h-control-sm");
    expect(screen.getByRole("combobox", { name: "Large" }).className).toContain("h-control-lg");
    expect(screen.getByRole("button", { name: "Large button" }).className).toContain("h-control-lg");
    expect(screen.getByRole("button", { name: "Icon action" }).className).toContain("w-control-lg");
  });

  it("styles native selects consistently, including invalid and disabled states", () => {
    render(<label htmlFor="native-view">Native view<NativeSelect id="native-view" controlSize="lg" aria-invalid="true" disabled><option>List</option></NativeSelect></label>);
    const select = screen.getByRole("combobox", { name: "Native view" });
    expect(select.className).toContain("h-control-lg");
    expect(select.className).toContain("aria-[invalid=true]:border-destructive");
    expect(select.className).toContain("disabled:bg-disabled");
    expect(select.getAttribute("aria-invalid")).toBe("true");
  });

  it("opens a drawer with keyboard, closes with Escape, and restores focus", async () => {
    const user = userEvent.setup();
    render(<Drawer><DrawerTrigger>Open drawer</DrawerTrigger><DrawerContent><DrawerTitle>Details</DrawerTitle><DrawerDescription>Drawer description</DrawerDescription></DrawerContent></Drawer>);
    const trigger = screen.getByRole("button", { name: "Open drawer" });
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Details" })).toBeDefined();
    expect(screen.getByRole("dialog", { name: "Details" }).getAttribute("data-motion")).toBe("drawer");
    expect(screen.getByRole("dialog", { name: "Details" }).getAttribute("data-side")).toBe("right");
    expect(screen.getByRole("button", { name: "Close drawer" })).toBeDefined();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("opens and closes the existing dialog from the keyboard", async () => {
    const user = userEvent.setup();
    render(<Dialog><DialogTrigger>Open dialog</DialogTrigger><DialogContent><DialogTitle>Confirmation</DialogTitle><DialogDescription>Confirm the action.</DialogDescription></DialogContent></Dialog>);
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Confirmation" })).toBeDefined();
    expect(screen.getByRole("dialog", { name: "Confirmation" }).getAttribute("data-motion")).toBe("surface");
    expect(document.querySelector('[data-motion="overlay"]')).not.toBeNull();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open dialog" })));
  });

  it("selects an option with the keyboard", async () => {
    const user = userEvent.setup();
    const scrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    try {
      render(<Select><SelectTrigger aria-label="Choose a view"><SelectValue placeholder="Choose" /></SelectTrigger><SelectContent><SelectItem value="one">One</SelectItem><SelectItem value="two">Two</SelectItem></SelectContent></Select>);
      await user.tab();
      await user.keyboard("{ArrowDown}");
      expect(await screen.findByRole("option", { name: "One" })).toBeDefined();
      await user.keyboard("{Enter}");
      expect(screen.getByRole("combobox", { name: "Choose a view" }).textContent).toContain("One");
    } finally {
      HTMLElement.prototype.scrollIntoView = scrollIntoView;
    }
  });

  it("shows a tooltip on keyboard focus", async () => {
    const user = userEvent.setup();
    render(<TooltipProvider delayDuration={0}><Tooltip><TooltipTrigger>Help</TooltipTrigger><TooltipContent>More information</TooltipContent></Tooltip></TooltipProvider>);
    await user.tab();
    expect((await screen.findByRole("tooltip")).textContent).toBe("More information");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
  });

  it("opens a menu and chooses an enabled item with the keyboard", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<DropdownMenu><DropdownMenuTrigger>Options</DropdownMenuTrigger><DropdownMenuContent><DropdownMenuItem disabled>Unavailable</DropdownMenuItem><DropdownMenuItem onSelect={onSelect}>Open</DropdownMenuItem></DropdownMenuContent></DropdownMenu>);
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("menuitem", { name: "Unavailable" }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("menu").getAttribute("data-motion")).toBe("menu");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it("navigates tabs using arrow keys", async () => {
    const user = userEvent.setup();
    render(<Tabs defaultValue="first"><TabsList aria-label="Views"><TabsTrigger value="first">First</TabsTrigger><TabsTrigger value="second">Second</TabsTrigger></TabsList><TabsContent value="first">First panel</TabsContent><TabsContent value="second">Second panel</TabsContent></Tabs>);
    await user.tab();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Second" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel").textContent).toBe("Second panel");
    expect(screen.getByRole("tabpanel").getAttribute("data-motion")).toBe("tab-panel");
  });
});

describe("shared structural primitives", () => {
  it("renders a named scrollable table with semantic headings and caption", () => {
    render(<Table containerLabel="Results"><TableCaption>Results list</TableCaption><TableHeader><TableRow><TableHead scope="col">Title</TableHead></TableRow></TableHeader><TableBody><TableRow><TableCell>Example</TableCell></TableRow></TableBody></Table>);
    expect(screen.getByRole("region", { name: "Results" }).tabIndex).toBe(0);
    expect(screen.getByRole("table", { name: "Results list" })).toBeDefined();
    expect(screen.getByRole("columnheader", { name: "Title" }).getAttribute("scope")).toBe("col");
    expect(screen.getByRole("table", { name: "Results list" }).className).toContain("type-table");
    expect(screen.getByRole("columnheader", { name: "Title" }).className).toContain("type-metadata");
  });

  it("exposes semantic separators and an avatar fallback", () => {
    render(<><Separator decorative={false} orientation="vertical" /><Avatar size="sm"><AvatarFallback>AB</AvatarFallback></Avatar></>);
    expect(screen.getByRole("separator").getAttribute("aria-orientation")).toBe("vertical");
    expect(screen.getByText("AB").parentElement?.className).toContain("size-8");
  });

  it("renders cards, badges and decorative loading skeletons", () => {
    render(<Card><CardHeader><CardTitle>Summary</CardTitle><CardDescription>Details</CardDescription><Badge variant="success">Ready</Badge><Skeleton data-testid="skeleton" /></CardHeader></Card>);
    expect(screen.getByRole("heading", { name: "Summary" })).toBeDefined();
    expect(screen.getByText("Ready").className).toContain("text-success");
    expect(screen.getByTestId("skeleton").getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByTestId("skeleton").className).toContain("motion-reduce:animate-none");
  });

  it("keeps surface variants explicit", () => {
    render(<><Card data-testid="flat" /><Card variant="inset" data-testid="inset" /><Card variant="raised" data-testid="raised" /></>);
    expect(screen.getByTestId("flat").className).not.toContain("shadow-soft");
    expect(screen.getByTestId("inset").className).toContain("bg-surface-inset");
    expect(screen.getByTestId("raised").className).toContain("shadow-soft");
  });
});
