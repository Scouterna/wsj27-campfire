import { CloseIcon, useFullScreen } from "@scouterna/wsj27-campfire-ui"
import { Link } from "@tanstack/react-router"
import {
  AttributionControl,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl"
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react"

import type { Coordinates } from "../../../model/Itinerary"
import { MapFrame } from "../../components/mapframe/MapFrame"
import { basemapStyle, readPalette } from "../journey/map/route-style"

import "maplibre-gl/dist/maplibre-gl.css"
import "../journey/map/palette.css"
import "./OverviewMap.css"

/**
 * One place on the overview map and how many are there.
 */
export interface OverviewSpot {
  /**
   * How many units and patrols are there.
   */
  readonly count: number
  /**
   * Whether they are on the road rather than at a place.
   */
  readonly isMoving: boolean
  /**
   * The place's label, which names the spot.
   */
  readonly label: string
  /**
   * Who is there, in the order the overview lists them.
   */
  readonly members: readonly SpotMember[]
  /**
   * Where it is.
   */
  readonly position: Coordinates
}

/**
 * One unit or IST patrol at a spot.
 */
export interface SpotMember {
  /**
   * The unit's or the patrol's key, which its journey opens by.
   */
  readonly key: string
  /**
   * What it is called – "Avdelning 2 · Bävern".
   */
  readonly name: string
}

export type OverviewMapProps = {
  /**
   * The moment looked at, which a unit's journey opens at.
   */
  readonly at: Date
  /**
   * The slider and the play control, shown over the map once it fills the screen.
   */
  readonly controls?: ReactNode
  /**
   * The spots to show.
   */
  readonly spots: readonly OverviewSpot[]
}

// The whole region the trip passes through, so the map holds still as the moment moves
// rather than jumping to frame whoever is where.
const region = new LngLatBounds([11.5, 53.4], [26, 59.6])

/**
 * Where everyone is at once, on one map of the region: a count at every place someone is,
 * brighter for those on the road.
 * @param props The spots.
 * @returns The map.
 */
export function OverviewMap(props: OverviewMapProps): ReactElement {
  const { at, spots } = props
  // The spot opened, by its place's label, so the card follows the place while the moment
  // moves and its list changes under it.
  const [picked, setPicked] = useState<string>()
  const open = spots.find((spot) => spot.label === picked)
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | undefined>(undefined)
  const frameRef = useRef<HTMLDivElement>(null)
  const fullScreen = useFullScreen(frameRef)

  useEffect(() => {
    const container = containerRef.current
    if (container === null) {
      return
    }
    setWorkerUrl(workerUrl)
    let map: MapLibreMap
    try {
      map = new MapLibreMap({
        attributionControl: false,
        bounds: region,
        container,
        cooperativeGestures: true,
        dragRotate: false,
        fitBoundsOptions: { padding: 24 },
        pitchWithRotate: false,
        style: basemapStyle(readPalette(container), {}, []),
        touchPitch: false,
      })
    } catch {
      // No WebGL – the list under the map says the same.
      return
    }
    map.on("error", () => {
      // A tile that does not arrive leaves the counts standing on the plain land.
    })
    map.addControl(new NavigationControl({ showCompass: false }), "bottom-right")
    map.addControl(new AttributionControl({ compact: true }), "bottom-left")
    const observer = new ResizeObserver(() => {
      map.resize()
      map.fitBounds(region, { animate: false, padding: 24 })
    })
    observer.observe(container)
    mapRef.current = map
    return () => {
      observer.disconnect()
      map.remove()
      mapRef.current = undefined
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (map === undefined) {
      return
    }
    const markers = spots.map((spot) => {
      // A button the map draws rather than React, because MapLibre places its markers
      // itself, outside the tree.
      const element = document.createElement("button")
      element.type = "button"
      element.className = [
        "overview-spot",
        spot.isMoving ? "overview-spot-moving" : "",
        spot.label === picked ? "overview-spot-picked" : "",
      ].join(" ")
      element.textContent = String(spot.count)
      element.ariaLabel = `${spot.label}, ${String(spot.count)}`
      element.addEventListener("click", () => {
        setPicked(spot.label)
      })
      return new Marker({ anchor: "center", element })
        .setLngLat([spot.position.longitude, spot.position.latitude])
        .addTo(map)
    })
    return () => {
      for (const marker of markers) {
        marker.remove()
      }
    }
  }, [picked, spots])

  // The page's own gestures scroll past the map in its place, so it asks for two fingers
  // there; full screen it has the screen to itself, and takes one.
  useEffect(() => {
    mapRef.current?.cooperativeGestures[fullScreen.isFullScreen ? "disable" : "enable"]()
  }, [fullScreen.isFullScreen])

  return (
    <MapFrame
      controls={props.controls}
      frame={frameRef}
      fullScreenToggle={fullScreen.registerToggle}
      isFullScreen={fullScreen.isFullScreen}
      onFullScreenToggle={fullScreen.toggle}
    >
      <div aria-label="Karta över var alla är" className="overview-map" role="region">
        <div className="overview-map-canvas" ref={containerRef} />
        {open === undefined ? null : (
          <SpotCard
            at={at}
            onClose={() => {
              setPicked(undefined)
            }}
            spot={open}
          />
        )}
      </div>
    </MapFrame>
  )
}

type SpotCardProps = {
  /**
   * The moment looked at, which a unit's journey opens at.
   */
  readonly at: Date
  /**
   * Closes the card.
   */
  readonly onClose: () => void
  /**
   * The spot the card is about.
   */
  readonly spot: OverviewSpot
}

/**
 * Who is at a spot – the place, and every unit and patrol there, each opening its journey
 * at the same moment.
 * @param props The moment, the spot, and what closing does.
 * @returns The card.
 */
function SpotCard(props: SpotCardProps): ReactElement {
  return (
    <section aria-label={props.spot.label} className="overview-map-card">
      <header>
        <strong>{props.spot.label}</strong>
        <button aria-label="Stäng" onClick={props.onClose} type="button">
          <CloseIcon size={16} />
        </button>
      </header>
      <ul>
        {props.spot.members.map((member) => (
          <li key={member.key}>
            <Link search={{ enhet: member.key, vid: props.at.toISOString() }} to="/journey">
              {member.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
