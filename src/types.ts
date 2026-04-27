/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type Direction = 'North' | 'South' | 'East' | 'West';

export interface RoadStatus {
  direction: Direction;
  vehicleCount: number;
  capacity: number;
  suggestedClearance: number; // Number of vehicles predicted to pass
  vehiclesWent: number; // Predicted vehicles to clear in this cycle
  vehiclesLeft: number; // Predicted vehicles remaining after cycle
  predictedDuration: number; // How long this signal should stay green (in seconds)
  cumulativeCleared: number; // Total vehicles cleared across all cycles
  congestionLevel: 'Low' | 'Medium' | 'High' | 'Critical';
  signalStatus: 'RED' | 'YELLOW' | 'GREEN';
}

export interface SpeedViolation {
  id: string;
  timestamp: string;
  plateNumber: string;
  vehicleType: string;
  speed: number;
  direction: Direction;
}

export interface SystemHealth {
  countingAccuracy: number;
  detectionRate: number;
  predictionConfidence: number;
}

export interface TrafficAnalysisResult {
  roads: RoadStatus[];
  violations: SpeedViolation[];
  summary: string;
  health: SystemHealth;
}
