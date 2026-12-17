export interface TestList {
  id: number;
  testCode?: string;
  name: string;
  price: number;
  category: string;
  testNameAbbr?: string;
  turnAroundSeconds?: number; // TAT in seconds, shown to users as HH:MM:SS
  discountAmount?: number;
  discountPercent?: number;
  discountedPrice?: number;
}

export interface TestForm {
    category: string;
    name: string;
    price?: number;
    testNameAbbr?: string;
    turnAroundSeconds?: number;
}

export interface TestReferancePoint {
    id: number;
    testReferenceCode?: string;
    category: string;
    testName: string;
    testDescription: string;
    units: string;
    gender: string;
    minReferenceRange: number;
    maxReferenceRange: number;
    ageMin: number;
    ageMax?: number; 
    createdBy?: string; 
    updatedBy?: string; 
    createdAt?: string; 
    updatedAt?: string;
    minAgeUnit?: string;
    maxAgeUnit?: string;
    reportJson?: string;
    parameterId?: number;
    parameterName?: string;
    referenceRanges?: string;
    dropdown?: string;
}



// export interface TestReferancePoint {
//     id: number;
//     category: string;
//     testName: string;
//     testDescription: string;
//     units: string;
//     gender: string;
//     minReferenceRange: number;
//     maxReferenceRange: number;
//     ageMin: number;
//     // ageMax: number;
//     // createdBy: string;
//     // updatedBy: string;
//     // createdAt: string;
//     // updatedAt: string;
//     // minAgeUnit: string;
//     // maxAgeUnit: string;
//     ageMax?: number;
//     createdBy?: string;
//     updatedBy?: string;
//     createdAt?: string;
//     updatedAt?: string;
//     minAgeUnit?: string;
//     maxAgeUnit?: string;
// }



