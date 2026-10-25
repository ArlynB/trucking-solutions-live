
import { useState } from "react";

type Props = {
  onBack: () => void;
  requestedNet: number;
};

const truckTypes = {
  sleeper20: {
    label: "Sleeper + 20-ft Container",
    tare: 31000,
  },
  sleeper40: {
    label: "Sleeper + 40-ft Container",
    tare: 35000,
  },
  dayCab: {
    label: "Day Cab + Dry Van",
    tare: 29000,
  },
  sleeperVan: {
    label: "Sleeper + Dry Van",
    tare: 32000,
  },
};

type TruckType = keyof typeof truckTypes;

export default function TruckConfiguration({
  onBack,
  requestedNet,
}: Props) {
  const [truckType, setTruckType] =
    useState<TruckType>("sleeper40");

  const [tareInput, setTareInput] = useState("35000");
  const [cargoInput, setCargoInput] = useState("44000");

  const tare = Number(tareInput);
  const cargoLimit = Number(cargoInput);

  const valid =
    tareInput.trim() !== "" &&
    cargoInput.trim() !== "" &&
    Number.isFinite(tare) &&
    Number.isFinite(cargoLimit) &&
    tare >= 0 &&
    tare < 80000 &&
    cargoLimit > 0;

  const availableCargo = valid
    ? Math.min(80000 - tare, cargoLimit)
    : 0;

  const plannedGrossCeiling = tare + availableCargo;

  const pounds = (n: number) =>
    n.toLocaleString("en-US", {
      maximumFractionDigits: 1,
    });

  function changeTruck(type: TruckType) {
    setTruckType(type);
    setTareInput(String(truckTypes[type].tare));
  }

  return (
    <div className="content">
      <div className="eyebrow">
        STEP 02 OF 04 · TRUCK CONFIGURATION
      </div>

      <h1>Truck Configuration</h1>

      <p className="muted">
        Configure the truck and review available
        cargo capacity before optimization.
      </p>

      <section className="card">
        <h2>Truck Information</h2>

        <div className="fields">
          <div>
            <label>Truck / Trailer Type</label>
            <select
              value={truckType}
              onChange={(e) =>
                changeTruck(e.target.value as TruckType)
              }
              style={{
                width: "100%",
                padding: 11,
                borderRadius: 7,
                border: "1px solid #dce4e8",
                background: "white",
                color: "#17303b",
              }}
            >
              {Object.entries(truckTypes).map(
                ([key, truck]) => (
                  <option key={key} value={key}>
                    {truck.label}
                  </option>
                )
              )}
            </select>
          </div>

          <div>
            <label>Empty Truck Tare (lb)</label>
            <input
              type="number"
              value={tareInput}
              onChange={(e) =>
                setTareInput(e.target.value)
              }
            />
          </div>

          <div>
            <label>Cargo Planning Limit (lb)</label>
            <input
              type="number"
              value={cargoInput}
              onChange={(e) =>
                setCargoInput(e.target.value)
              }
            />
          </div>
        </div>

        <p className="muted">
          Estimated tare is populated from the
          selected truck type. Employees can
          override it when actual weight is known.
        </p>
      </section>

      <section className="card">
        <h2>Weight and Capacity Summary</h2>

        <div className="summary">
          <div className="stat">
            Requested Net Weight
            <strong>{pounds(requestedNet)} lb</strong>
          </div>

          <div className="stat">
            Available Cargo Capacity
            <strong>
              {valid ? pounds(availableCargo) : "—"} lb
            </strong>
          </div>

          <div className="stat">
            Maximum Planned Gross
            <strong>
              {valid
                ? pounds(plannedGrossCeiling)
                : "—"} lb
            </strong>
          </div>
        </div>

        {!valid && (
          <p style={{ color: "#b42318" }}>
            Enter a valid truck tare below 80,000 lb
            and a positive cargo planning limit.
          </p>
        )}

        {valid && requestedNet > availableCargo && (
          <p style={{ color: "#b45309" }}>
            Warning: Requested material net weight
            exceeds this truck's available cargo
            capacity. One truck cannot fulfill the
            entire order, even before packaging.
          </p>
        )}

        {valid && (
          <p className="muted">
            Cargo capacity is the smaller of the
            planning limit or 80,000 lb minus truck
            tare. Actual package selection may
            result in a lower loaded weight.
          </p>
        )}
      </section>

      <section className="card">
        <h2>Operational Weight Guidelines</h2>

        <p className="muted">
          Patrick identified approximately 22,500 lb
          per trailer half as an operating guideline.
          Front/back weight distribution, axle loads,
          and load securement are not yet validated by
          this prototype.
        </p>

        <p className="muted">
          Planning estimates must be verified against
          actual vehicle and scale measurements
          before shipment.
        </p>
      </section>

      <button
        className="button secondary"
        onClick={onBack}
      >
        ← Back to Order Intake
      </button>

      <p className="muted">
        Next development phase: connect this
        configuration to Myli's single-truck optimizer.
      </p>
    </div>
  );
}

